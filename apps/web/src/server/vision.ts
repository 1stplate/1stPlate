import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { schema } from "@1stplate/db";
import { and, eq, gte, sql } from "drizzle-orm";
import type { z } from "zod";
import { labelRead } from "@/lib/label";
import { mealRead } from "@/lib/meal";
import { db } from "./db";

const { aiScan, profile } = schema;

/**
 * Reading food photos with a vision model. Set ANTHROPIC_API_KEY to turn it
 * on; AI_MODEL picks the model. The photo goes to the provider and is not
 * stored here. Bringing your own key is planned (#166).
 */
export const DEFAULT_MODEL = "claude-haiku-5-5";
export const visionModel = () => process.env.AI_MODEL?.trim() || DEFAULT_MODEL;
export const visionAvailable = () => Boolean(process.env.ANTHROPIC_API_KEY?.trim());

/** The model couldn't read the photo: it declined, timed out or returned nothing usable. */
export class ReadFailed extends Error {}

let client: Anthropic | undefined;
// Created on first use; the SDK reads ANTHROPIC_API_KEY and ANTHROPIC_BASE_URL itself.
const anthropic = () => (client ??= new Anthropic({ timeout: 45_000, maxRetries: 1 }));

export type ModelImage = { data: Uint8Array; mediaType: "image/jpeg" };

async function read<T extends z.ZodType>(image: ModelImage, instructions: string, shape: T): Promise<z.infer<T>> {
  let response;
  try {
    response = await anthropic().messages.parse({
      model: visionModel(),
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
export const readLabel = (image: ModelImage) => read(image, LABEL_INSTRUCTIONS, labelRead);

const MEAL_INSTRUCTIONS = `List the foods in this photo so they can be logged.
- isFood: false if the photo isn't of food or drink.
- One item per separate food (e.g. rice, chicken, broccoli), not per ingredient of a mixed dish (a burrito is one item).
- name: how a person would say it. For a packaged product with a visible brand, the brand and product, e.g. "Monster Energy Zero Sugar".
- search: one to three plain words to find it in a food database, most important first. Include the brand for a branded product.
- grams: your best estimate of the weight as served. Use the plate, cutlery and hands for scale. For a can or bottle, its contents.
- Leave out drinks you can't see the size of, and anything you can't identify.
- label: if a nutrition label can be read in the photo, read it: copy numbers exactly as printed, prefer the per-serving column, servingGrams from the net contents if the serving is only a count, kcal if printed (else kJ), sodium in mg, null for anything not printed. Otherwise null.`;

/** Read the foods on a plate. */
export const readMeal = (image: ModelImage) => read(image, MEAL_INSTRUCTIONS, mealRead);

/** Scans made today, in the user's time zone. */
async function scansToday(userId: string, executor: Pick<typeof db, "select">) {
  const [prefs] = await executor.select({ timezone: profile.timezone }).from(profile).where(eq(profile.userId, userId));
  const tz = prefs?.timezone ?? "UTC";
  const startOfDay = sql`(date_trunc('day', now() at time zone ${tz}) at time zone ${tz})`;
  const [{ count }] = await executor
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(aiScan)
    .where(and(eq(aiScan.userId, userId), gte(aiScan.createdAt, startOfDay)));
  return count;
}
export const scansUsedToday = (userId: string) => scansToday(userId, db);

/**
 * Take one of today's scans, before calling the model. False when the limit
 * is reached. One at a time per account, so two at once can't both take the last.
 */
export function takeScan(userId: string, kind: "label" | "meal", limit: number | null) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`ai-scan:${userId}`}))`);
    if (limit !== null && (await scansToday(userId, tx)) >= limit) return false;
    await tx.insert(aiScan).values({ userId, kind, model: visionModel() });
    return true;
  });
}
