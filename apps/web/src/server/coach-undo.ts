import type { z } from "zod";
import type { Call } from "./mcp";
import { eventInput } from "./routes/events";
import { exerciseInput } from "./routes/exercises";
import { goalInput } from "./routes/goals";
import { moodInput } from "./routes/mood";
import { nutritionInput } from "./routes/nutrition";
import { profileInput } from "./routes/profile";
import { programInput } from "./routes/programs";
import { recipeInput } from "./routes/recipes";
import { routineInput } from "./routes/routines";
import { sleepInput } from "./routes/sleep";
import { stressInput } from "./routes/stress";
import { supplementInput } from "./routes/supplements";
import { templateInput } from "./routes/templates";
import { workoutInput } from "./routes/workouts";

/** A call against /api/v1 that the coach makes later: to undo a change, or to make a confirmed delete. */
export type ApiCall = { method: "POST" | "PUT" | "PATCH" | "DELETE"; path: string; body?: unknown };

type Args = Record<string, unknown>;

/**
 * How to undo one tool's change. `before` runs ahead of the change and reads
 * what it will replace; `after` works from the tool's result (e.g. a new id).
 * Either returns null when this change can't be undone.
 */
type UndoPlan = {
  before?: (args: Args, call: Call) => Promise<ApiCall[] | null>;
  after?: (args: Args, result: unknown) => ApiCall[] | null;
};

const idOf = (value: unknown) =>
  value && typeof value === "object" && "id" in value && typeof value.id === "string" ? value.id : null;

/** Undo a create by deleting what it made. */
const created = (base: string): UndoPlan => ({
  after: (_args, result) => {
    const id = idOf(result);
    return id ? [{ method: "DELETE", path: `${base}/${id}` }] : null;
  },
});

/** The old value, sent back through the route's own input schema; null when it doesn't fit. */
function fit(schema: z.ZodType, value: unknown) {
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Undo a full replace (PUT) by putting the old version back. */
const replaced = (base: string, schema: z.ZodType): UndoPlan => ({
  before: async (args, call) => {
    const path = `${base}/${args.id}`;
    const body = fit(schema, await call("GET", path));
    return body === null ? null : [{ method: "PUT", path, body }];
  },
});

/** The keys a patch changes, with their values before it. */
function pick(before: unknown, changes: unknown) {
  if (!before || typeof before !== "object" || !changes || typeof changes !== "object") return null;
  const old = before as Args;
  return Object.fromEntries(Object.keys(changes).map((k) => [k, old[k] ?? null]));
}

/** Undo a patch by patching the changed keys back. */
const patched = (path: (args: Args) => string, read: (args: Args, call: Call) => Promise<unknown>, changes: (args: Args) => unknown, schema: z.ZodType): UndoPlan => ({
  before: async (args, call) => {
    const body = fit(schema, pick(await read(args, call), changes(args)));
    return body === null ? null : [{ method: "PATCH", path: path(args), body }];
  },
});

/** Undo a daily check-in (mood, stress) by putting back the day's old one, or clearing the day. */
const daily = (base: string, schema: z.ZodType): UndoPlan => ({
  before: async (args, call) => {
    const day = String(args.day);
    const rows = (await call("GET", `${base}?from=${day}&to=${day}`)) as { day: string; score: number; note: string | null }[];
    const old = rows.find((r) => r.day === day);
    if (!old) return [{ method: "DELETE", path: `${base}/${day}` }];
    const body = fit(schema, { score: old.score, note: old.note });
    return body === null ? null : [{ method: "PUT", path: `${base}/${day}`, body }];
  },
});

type Area = { score: number | null; parts: Record<string, number> | null } | null;

const findIn = (list: unknown, id: unknown) => (Array.isArray(list) ? list.find((x) => idOf(x) === id) : undefined);

export const UNDO: Record<string, UndoPlan> = {
  create_exercise: created("/exercises"),
  create_template: created("/templates"),
  copy_template: created("/templates"),
  create_template_folder: created("/templates/folders"),
  create_routine: created("/routines"),
  create_event: created("/events"),
  create_program: created("/programs"),
  create_starter_program: created("/programs"),
  create_supplement: created("/supplements"),
  log_supplement: created("/supplements/intakes"),
  create_food: created("/foods"),
  create_recipe: created("/recipes"),
  log_food: created("/food-log"),
  quick_add_food: created("/food-log"),
  start_workout: created("/workouts"),
  log_workout: created("/workouts"),
  log_measurement: created("/measurements"),
  create_goal: created("/goals"),
  log_blood_work: created("/blood/draws"),
  create_blood_marker: created("/blood/markers"),

  update_template: replaced("/templates", templateInput.content),
  update_routine: replaced("/routines", routineInput.content),
  update_program: replaced("/programs", programInput.content),
  update_recipe: replaced("/recipes", recipeInput.content),
  order_recipes: {
    before: async (_args, call) => {
      const recipes = (await call("GET", "/recipes")) as { id: string }[];
      return [{ method: "PUT", path: "/recipes/order", body: { ids: recipes.map((r) => r.id) } }];
    },
  },
  update_workout: replaced("/workouts", workoutInput.content),
  update_supplement: {
    // No single-supplement read: find it in the list.
    before: async (args, call) => {
      const body = fit(supplementInput.content, findIn(await call("GET", "/supplements"), args.id));
      return body === null ? null : [{ method: "PUT", path: `/supplements/${args.id}`, body }];
    },
  },

  update_exercise: patched(
    (a) => `/exercises/${a.id}`,
    (a, call) => call("GET", `/exercises/${a.id}`),
    (a) => a.changes,
    exerciseInput.patch,
  ),
  update_goal: patched(
    (a) => `/goals/${a.id}`,
    async (a, call) => findIn(await call("GET", "/goals"), a.id),
    (a) => a.changes,
    goalInput.patch,
  ),
  update_event: patched(
    (a) => `/events/${a.id}`,
    async (a, call) => findIn(await call("GET", "/events"), a.id),
    (a) => a.changes,
    eventInput.patch,
  ),
  move_program: patched(
    (a) => `/programs/${a.id}`,
    (a, call) => call("GET", `/programs/${a.id}`),
    (a) => a.changes,
    programInput.patch,
  ),
  update_profile: patched(
    () => "/profile",
    (_a, call) => call("GET", "/profile"),
    (a) => a,
    profileInput.patch,
  ),

  set_exercise_note: {
    before: async (args, call) => {
      const old = (await call("GET", `/exercises/${args.id}`)) as { stickyNote: string | null };
      return [{ method: "PUT", path: `/exercises/${args.id}/note`, body: { note: old.stickyNote } }];
    },
  },
  move_template: {
    before: async (args, call) => {
      const old = (await call("GET", `/templates/${args.id}`)) as { folderId: string | null };
      return [{ method: "PUT", path: `/templates/${args.id}/folder`, body: { folderId: old.folderId } }];
    },
  },
  set_nutrition_target: {
    before: async (_args, call) => {
      const body = fit(nutritionInput.target, await call("GET", "/nutrition/target"));
      return body === null ? null : [{ method: "PUT", path: "/nutrition/target", body }];
    },
  },
  check_program_session: {
    after: (args) => [{ method: "PUT", path: `/programs/${args.programId}/sessions/${args.sessionId}/done`, body: { done: !args.done } }],
  },
  check_routine_item: {
    // Unticking a weigh-in or mood item removes its value, which can't be put back here.
    after: (args) =>
      args.checked ? [{ method: "PUT", path: `/routines/${args.routineId}/days/${args.day}/items/${args.itemId}`, body: { checked: false } }] : null,
  },

  log_mood: daily("/mood", moodInput.checkIn),
  log_stress: daily("/stress", stressInput.checkIn),
  log_sleep: {
    before: async (args, call) => {
      const day = String(args.day);
      const [old] = (await call("GET", `/sleep?from=${day}&to=${day}`)) as unknown[];
      if (!old) return [{ method: "DELETE", path: `/sleep/${day}` }];
      const body = fit(sleepInput.night, old);
      return body === null ? null : [{ method: "PUT", path: `/sleep/${day}`, body }];
    },
  },
  log_weekly_check_in: {
    before: async (args, call) => {
      const day = String(args.day);
      const rows = (await call("GET", `/weekly-check-ins?from=${day}&to=${day}`)) as { day: string; areas: Record<string, Area> }[];
      const old = rows.find((r) => r.day === day);
      if (!old) return [{ method: "DELETE", path: `/weekly-check-ins/${day}` }];
      // An area scored by its parts is sent back as parts only; its score is their average.
      const areas = Object.fromEntries(
        Object.entries(old.areas)
          .filter(([, a]) => a)
          .map(([name, a]) => [name, a!.parts ? { parts: a!.parts } : { score: a!.score }]),
      );
      return [{ method: "PUT", path: `/weekly-check-ins/${day}`, body: areas }];
    },
  },
};

/** The calls that undo `tool`'s change, worked out around running it. */
export async function runWithUndo(tool: string, args: Args, call: Call, run: () => Promise<unknown>) {
  const plan = UNDO[tool];
  let undo: ApiCall[] | null = null;
  // A failed read only means no undo; the change itself still goes ahead.
  if (plan?.before) undo = await plan.before(args, call).catch(() => null);
  const result = await run();
  if (plan?.after) undo = plan.after(args, result);
  return { result, undo };
}
