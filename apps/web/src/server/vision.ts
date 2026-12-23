import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { schema } from "@1stplate/db";
import { and, eq, gte, sql } from "drizzle-orm";
import { z } from "zod";
import { labelRead } from "@/lib/label";
import { mealRead } from "@/lib/meal";
import { anthropicClient, type OpenAiKey, openAiFetch, type OwnKey } from "./ai";
import { db } from "./db";

const { aiScan, profile } = schema;

/**
 * Reading food photos with a vision model. Set ANTHROPIC_API_KEY to turn it
 * on; AI_MODEL picks the model. People can use their own key instead (server/ai.ts).
 * The photo goes to the provider and is not stored here.
 */
export const DEFAULT_MODEL = "claude-haiku-5-5";
export const visionModel = () => process.env.AI_MODEL?.trim() || DEFAULT_MODEL;
export const visionAvailable = () => Boolean(process.env.ANTHROPIC_API_KEY?.trim());

/** The model couldn't read the photo: it declined, timed out or returned nothing usable. */
export class ReadFailed extends Error {}

let client: Anthropic | undefined;
// Created on first use; the SDK reads ANTHROPIC_API_KEY and ANTHROPIC_BASE_URL itself.
const hosted = () => (client ??= anthropicClient(undefined, { timeout: 45_000, maxRetries: 1 }));

export type ModelImage = { data: Uint8Array; mediaType: "image/jpeg" };

/** The model a scan uses: the person's own key's, else this instance's. */
export const scanModel = (key: OwnKey | null) => (key ? (key.model ?? DEFAULT_MODEL) : visionModel());

async function read<T extends z.ZodType>(image: ModelImage, instructions: string, shape: T, key: OwnKey | null): Promise<z.infer<T>> {
  if (key?.provider === "openai") return readOpenAi(image, instructions, shape, key);
  const api = key ? anthropicClient(key.apiKey, { timeout: 45_000, maxRetries: 1 }) : hosted();
  let response;
  try {
    response = await api.messages.parse({
      model: scanModel(key),
      max_tokens: 4000,
      // Copying numbers off a photo needs little reasoning.
      output_config: { effort: "low", format: zodOutputFormat(shape) },
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: image.mediaType, data: Buffer.from(image.data).toString("base64") } },
            { type: "text", text: instructions },
          ],
        },
      ],
    });
  } catch (err) {
    console.error("vision: request failed", err instanceof Error ? err.message : err);
    throw new ReadFailed();
  }
  if (response.stop_reason !== "end_turn" || !response.parsed_output) {
    console.error("vision: no result", response.stop_reason);
    throw new ReadFailed();
  }
  return response.parsed_output as z.infer<T>;
}

/** The same read on an OpenAI-compatible server: the shape goes in the prompt, and the JSON reply is checked against it. */
async function readOpenAi<T extends z.ZodType>(image: ModelImage, instructions: string, shape: T, key: OpenAiKey): Promise<z.infer<T>> {
  const jsonSchema = JSON.stringify(z.toJSONSchema(shape, { io: "output", unrepresentable: "any" }));
  let text = "";
  try {
    const res = await openAiFetch(
      key,
      "/chat/completions",
      {
        model: key.model,
        messages: [
          {
            role: "user",
            content: [
              { type: "image_url", image_url: { url: `data:${image.mediaType};base64,${Buffer.from(image.data).toString("base64")}` } },
              { type: "text", text: `${instructions}\n\nReply with only a JSON object that matches this JSON Schema:\n${jsonSchema}` },
            ],
          },
        ],
      },
      45_000,
    );
    const body = (await res.json()) as { choices?: { message?: { content?: string | null } }[] };
    text = body.choices?.[0]?.message?.content ?? "";
  } catch (err) {
    console.error("vision: request failed", err instanceof Error ? err.message : err);
    throw new ReadFailed();
  }
  const parsed = shape.safeParse(jsonIn(text));
  if (!parsed.success) {
    console.error("vision: no result", "reply didn't match the shape");
    throw new ReadFailed();
  }
  return parsed.data;
}

/** The JSON object in a reply, which may come wrapped in a code fence or words. */
function jsonIn(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

const LABEL_INSTRUCTIONS = `Read the nutrition label in this photo. Copy numbers exactly as printed; don't estimate.
- isLabel: false if there is no nutrition label.
- name and brand: only if printed on what's visible.
- barcode: the digits under a barcode, if one shows.
- basis: "serving" if you copy the per-serving column, "100g" for the per 100 g (or 100 ml) column. Prefer per serving when both are printed.
- servingName and servingGrams: the serving as printed (e.g. "2 cookies", 30). For ml, use the ml number.
- If the serving is only a count (e.g. "1 can"), take servingGrams from the net contents printed on the package (ml counts as g; 1 fl oz is 29.6 ml).
- Energy: kcal if printed, else kJ. Sodium in mg; if only salt is printed, sodium is salt × 400 mg per g.
- Use null for anything not printed.`;

/** Read a nutrition label. */
export const readLabel = (image: ModelImage, key: OwnKey | null) => read(image, LABEL_INSTRUCTIONS, labelRead, key);

const MEAL_INSTRUCTIONS = `List the foods in this photo so they can be logged.
- isFood: false if the photo isn't of food or drink.
- One item per separate food (e.g. rice, chicken, broccoli), not per ingredient of a mixed dish (a burrito is one item).
- name: how a person would say it. For a packaged product with a visible brand, the brand and product, e.g. "Monster Energy Zero Sugar".
- search: one to three plain words to find it in a food database, most important first. Include the brand for a branded product.
- grams: your best estimate of the weight as served. Use the plate, cutlery and hands for scale. For a can or bottle, its contents.
- Leave out drinks you can't see the size of, and anything you can't identify.
- label: if a nutrition label can be read in the photo, read it: copy numbers exactly as printed, prefer the per-serving column, servingGrams from the net contents if the serving is only a count, kcal if printed (else kJ), sodium in mg, null for anything not printed. Otherwise null.`;

/** Read the foods on a plate. */
export const readMeal = (image: ModelImage, key: OwnKey | null) => read(image, MEAL_INSTRUCTIONS, mealRead, key);

/** Scans made today on this instance's key, in the user's time zone. */
async function scansToday(userId: string, executor: Pick<typeof db, "select">) {
  const [prefs] = await executor.select({ timezone: profile.timezone }).from(profile).where(eq(profile.userId, userId));
  const tz = prefs?.timezone ?? "UTC";
  const startOfDay = sql`(date_trunc('day', now() at time zone ${tz}) at time zone ${tz})`;
  const [{ count }] = await executor
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(aiScan)
    .where(and(eq(aiScan.userId, userId), eq(aiScan.ownKey, false), gte(aiScan.createdAt, startOfDay)));
  return count;
}
export const scansUsedToday = (userId: string) => scansToday(userId, db);

/**
 * Take one of today's scans, before calling the model. False when the limit
 * is reached. One at a time per account, so two at once can't both take the last.
 * Scans on the person's own key are recorded but have no limit.
 */
export function takeScan(userId: string, kind: "label" | "meal", limit: number | null, key: OwnKey | null) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`ai-scan:${userId}`}))`);
    if (!key && limit !== null && (await scansToday(userId, tx)) >= limit) return false;
    await tx.insert(aiScan).values({ userId, kind, model: scanModel(key), ownKey: key !== null });
    return true;
  });
}
