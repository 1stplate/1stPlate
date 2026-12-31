import "server-only";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { searchExercises } from "@/lib/exercise-search";
import { METRIC_NAMES } from "@/lib/metrics";
import { STARTER_IDS } from "@/lib/programs";
import { api } from "./api";
import { MAX_UPLOAD_BYTES } from "./photos";
import { downloadImage } from "./remote-image";
import { asUser } from "./routes/_auth";
import { bloodInput } from "./routes/blood";
import { exerciseInput } from "./routes/exercises";
import { eventInput } from "./routes/events";
import { foodLogInput } from "./routes/food-log";
import { foodInput } from "./routes/foods";
import { recipeInput } from "./routes/recipes";
import { goalInput } from "./routes/goals";
import { importInput } from "./routes/import";
import { measurementInput } from "./routes/measurements";
import { moodInput } from "./routes/mood";
import { sleepInput } from "./routes/sleep";
import { stressInput } from "./routes/stress";
import { LIFE_AREAS_TEXT, weeklyCheckInInput } from "./routes/weekly-check-ins";
import { nutritionInput } from "./routes/nutrition";
import { profileInput } from "./routes/profile";
import { programInput } from "./routes/programs";
import { routineInput } from "./routes/routines";
import { supplementInput } from "./routes/supplements";
import { templateInput } from "./routes/templates";
import { workoutInput } from "./routes/workouts";

type User = Parameters<typeof asUser>[1];

const INSTRUCTIONS = `1stPlate is a fitness tracker. These tools read and change one person's training data so you can coach them.

- Units are SI: kilograms, metres, seconds, litres. Convert from what the person says, and check get_profile for their unit preference when talking back.
- Days are "YYYY-MM-DD" in the person's time zone (get_profile). Times are ISO 8601 with an offset.
- On a rucking set, weightKg is the pack's weight.
- Exercises are referenced by id. Find ids with search_exercises before building templates or workouts.
- A template is a reusable workout (exercises with target sets). A routine is a checklist of tasks, templates, supplements, water, mood and weigh-ins, optionally scheduled on weekdays. Ticking a supplement, water, mood or weight item logs it; mood and weight need a value (-2 to 2, or kg).
- A program is weeks of sessions leading up to an event (a race, a meet), dated from its start day. Each session has a template, or its own blocks (exercises with sets, reps, percent of their best one-rep max, distance or time), or just a note. To write one: ask for or create the event, look at their recent workouts and strength, then create_program with every week filled in: build gradually, make every fourth week easier, and taper before the event. create_starter_program makes a sound 5K, half marathon, marathon or strength meet program to use or change. Start a session with start_workout and programSessionId.
- Sleep: one night per day, named by the day they woke up (log_sleep). The health score is worked out from everything logged (get_health_score).
- A weekly check-in scores health, finance, connection and pursuit 1 to 10, each directly or through its sub-areas (then the area is their average). The day it's due is checkInDay in get_profile (0 = Monday).
- Supplements and medications share the supplement tools; their kind tells them apart. They are scheduled only through routines. Find ids with list_supplements.
- Import: import_history takes fitness.md or a Strong or Hevy export. Preview with dryRun first.
- Food: find foods with search_foods, then log_food under one of list_meals. Food nutrients are per 100 g (kcal, the rest in kg); log entries hold totals.
- A recipe is a food made from other foods (create_recipe). It shows up in search_foods and logs by its "serving".
- Blood work: a draw is one blood test (a day and optional lab) with results. Each result names a marker by metric from list_blood_markers, a value and one of that marker's units, plus the lab's range if printed. Flags (low, normal, high) use the lab's range, else a general one; they are not a diagnosis.
- Update tools replace the whole list they are given (exercises, sets, items): read the current version first and send it back with your changes.
- Tell the person what you changed. Ask before deleting anything.`;

/** For MCP clients only: the in-app coach can't be sent photos. */
const PHOTO_INSTRUCTIONS = `
- Photos: if you can see a photo of food yourself, name the foods, estimate their weights and use search_foods. Use scan_meal_photo or scan_label_photo when you only have a link or the file's data. Check the foods and weights with the person, then log_food.`;

const idArg = z.object({ id: z.uuid() });
export const text = (data: unknown) => ({
  content: [{ type: "text" as const, text: data === null || data === undefined ? "Done." : JSON.stringify(data, null, 2) }],
});
export const READ = { readOnlyHint: true, openWorldHint: false } as const;
export const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;
/** Changes nothing, but sends a photo to the AI provider. */
const SCAN = { readOnlyHint: true, openWorldHint: true } as const;
const DELETE = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false } as const;

/** A call to the API: `/api/v1<path>`, resolving to the parsed JSON (or null). */
export type Call = (method: string, path: string, body?: unknown) => Promise<unknown>;

/** Calls the API as `user`, in process. */
export function apiAs(user: User, origin: string, via?: "clients"): Call {
  return async (method, path, body) => {
    const request = asUser(
      new Request(new URL(`/api/v1${path}`, origin), {
        method,
        // A form sets its own content type, with the boundary.
        headers: body === undefined || body instanceof FormData ? undefined : { "content-type": "application/json" },
        body: body === undefined || body instanceof FormData ? body : JSON.stringify(body),
      }),
      user,
      via,
    );
    const response = await api.fetch(request);
    const data: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(`${method} ${path} failed (${response.status}): ${JSON.stringify(data)}`);
    }
    return data;
  };
}

type Annotations = typeof READ | typeof SCAN | typeof WRITE | typeof DELETE;
type ToolResult = ReturnType<typeof text>;

/** One coach tool: what MCP clients see and the in-app coach uses. */
export type CoachTool = {
  name: string;
  config: { title: string; description: string; inputSchema?: z.ZodObject; annotations: Annotations };
  run: (args: Record<string, unknown>) => Promise<ToolResult>;
};

export { INSTRUCTIONS as COACH_INSTRUCTIONS };

/**
 * The tools for one user. Every tool goes through the public API with `call`,
 * so validation, ownership checks and limits are the API's own. Shared by the
 * MCP server and the in-app coach (`server/coach.ts`).
 */
export function coachTools(call: Call): CoachTool[] {
  const q = (params: Record<string, string | number | undefined>) => {
    const s = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined) s.set(k, String(v));
    const str = s.toString();
    return str ? `?${str}` : "";
  };

  const tools: CoachTool[] = [];
  function tool<S extends z.ZodObject>(
    name: string,
    config: { title: string; description: string; inputSchema?: S; annotations: Annotations },
    run: (args: z.output<S>) => Promise<ToolResult>,
  ) {
    tools.push({ name, config, run: run as CoachTool["run"] });
  }

  // --- Overview and profile ---

  tool(
    "get_overview",
    {
      title: "Overview",
      description: "Start here. The person's profile, goals, nutrition targets, supplements, workout in progress, routines and templates.",
      annotations: READ,
    },
    async () => {
      const [profile, goals, nutrition, supplements, current, routines, templates] = await Promise.all([
        call("GET", "/profile"),
        call("GET", "/goals"),
        call("GET", "/nutrition/target"),
        call("GET", "/supplements"),
        call("GET", "/workouts/current"),
        call("GET", "/routines"),
        call("GET", "/templates"),
      ]);
      return text({ profile, goals, nutritionTarget: nutrition, supplements, workoutInProgress: current, routines, templates });
    },
  );

  tool("get_profile", { title: "Profile", description: "Units, food weight unit, time zone, height, birth date, sex, weekly check-in day and hidden dashboard widgets.", annotations: READ }, async () =>
    text(await call("GET", "/profile")),
  );

  tool(
    "update_profile",
    { title: "Update profile", description: "Change height (m), birth date, sex, units, food weight unit (g or oz), time zone or which dashboard widgets are hidden.", inputSchema: profileInput.patch, annotations: WRITE },
    async (args) => text(await call("PATCH", "/profile", args)),
  );

  // --- Exercises ---

  tool(
    "search_exercises",
    {
      title: "Search exercises",
      description: "Find exercises in the library (built-in and the person's own) by name, muscle or equipment.",
      inputSchema: z.object({
        query: z.string().max(100).optional().describe("Words in the name, e.g. 'bench press'"),
        muscle: z.string().max(60).optional().describe("Primary muscle, e.g. 'chest'"),
        equipment: z.string().max(60).optional().describe("e.g. 'barbell', 'dumbbell', 'body only'"),
        limit: z.int().min(1).max(100).default(25),
      }),
      annotations: READ,
    },
    async ({ query, muscle, equipment, limit }) => {
      type Row = { name: string; primaryMuscle: string | null; equipment: string | null };
      const has = (value: string | null, want?: string) => !want || (value ?? "").toLowerCase().includes(want.toLowerCase());
      const all = (await call("GET", "/exercises")) as Row[];
      const found = searchExercises(
        all.filter((e) => has(e.primaryMuscle, muscle) && has(e.equipment, equipment)),
        query ?? "",
      );
      return text({ total: found.length, exercises: found.slice(0, limit) });
    },
  );

  tool(
    "get_exercise",
    { title: "Exercise", description: "An exercise's details and the person's history with it.", inputSchema: idArg, annotations: READ },
    async ({ id }) => {
      const [exercise, history] = await Promise.all([call("GET", `/exercises/${id}`), call("GET", `/exercises/${id}/history`)]);
      return text({ exercise, history });
    },
  );

  tool(
    "create_exercise",
    { title: "Create exercise", description: "Add a custom exercise to the person's library.", inputSchema: exerciseInput.create, annotations: WRITE },
    async (args) => text(await call("POST", "/exercises", args)),
  );

  tool(
    "update_exercise",
    {
      title: "Update exercise",
      description: "Change one of the person's custom exercises. What it tracks is fixed once sets are logged.",
      inputSchema: z.object({ id: z.uuid(), changes: exerciseInput.patch }),
      annotations: WRITE,
    },
    async ({ id, changes }) => text(await call("PATCH", `/exercises/${id}`, changes)),
  );

  tool(
    "set_exercise_note",
    {
      title: "Set sticky note",
      description: "Set the person's sticky note on an exercise, shown every time they do it. Null clears it.",
      inputSchema: z.object({ id: z.uuid(), ...exerciseInput.note.shape }),
      annotations: WRITE,
    },
    async ({ id, note }) => text(await call("PUT", `/exercises/${id}/note`, { note })),
  );

  tool(
    "delete_exercise",
    { title: "Delete exercise", description: "Delete one of the person's custom exercises.", inputSchema: idArg, annotations: DELETE },
    async ({ id }) => text(await call("DELETE", `/exercises/${id}`)),
  );

  // --- Templates ---

  tool("list_templates", { title: "Templates", description: "All workout templates and folders.", annotations: READ }, async () =>
    text(await call("GET", "/templates")),
  );

  tool(
    "get_template",
    { title: "Template", description: "A template with its exercises and target sets.", inputSchema: idArg, annotations: READ },
    async ({ id }) => text(await call("GET", `/templates/${id}`)),
  );

  tool(
    "create_template",
    {
      title: "Create template",
      description: "Create a workout template: exercises in order, each with target sets (reps, weight in kg, RPE, duration, distance). For an EMOM or circuit, give the exercises one supersetGroup and set its timer in supersets.",
      inputSchema: templateInput.create,
      annotations: WRITE,
    },
    async (args) => text(await call("POST", "/templates", args)),
  );

  tool(
    "update_template",
    {
      title: "Update template",
      description: "Replace a template's name, notes, folder, full exercise list and superset timers. Read it first and keep what shouldn't change.",
      inputSchema: z.object({ id: z.uuid(), template: templateInput.content }),
      annotations: WRITE,
    },
    async ({ id, template }) => text(await call("PUT", `/templates/${id}`, template)),
  );

  tool(
    "copy_template",
    { title: "Copy template", description: "Duplicate a template.", inputSchema: idArg, annotations: WRITE },
    async ({ id }) => text(await call("POST", `/templates/${id}/copy`)),
  );

  tool(
    "create_template_folder",
    { title: "Create folder", description: "Create a folder for templates.", inputSchema: templateInput.folder, annotations: WRITE },
    async (args) => text(await call("POST", "/templates/folders", args)),
  );

  tool(
    "move_template",
    {
      title: "Move template",
      description: "Put a template in a folder, or take it out (folderId null).",
      inputSchema: z.object({ id: z.uuid(), folderId: z.uuid().nullable() }),
      annotations: WRITE,
    },
    async ({ id, folderId }) => text(await call("PUT", `/templates/${id}/folder`, { folderId })),
  );

  tool(
    "delete_template",
    { title: "Delete template", description: "Delete a template. It is also removed from routines.", inputSchema: idArg, annotations: DELETE },
    async ({ id }) => text(await call("DELETE", `/templates/${id}`)),
  );

  tool(
    "delete_template_folder",
    { title: "Delete folder", description: "Delete a folder. Its templates are kept, outside any folder.", inputSchema: idArg, annotations: DELETE },
    async ({ id }) => text(await call("DELETE", `/templates/folders/${id}`)),
  );

  // --- Routines ---

  tool("list_events", { title: "Events", description: "Races, meets and other days they train for.", annotations: READ }, async () =>
    text(await call("GET", "/events")),
  );

  tool(
    "create_event",
    { title: "Create event", description: "Add an event to train for: a name and day.", inputSchema: eventInput.create, annotations: WRITE },
    async (args) => text(await call("POST", "/events", args)),
  );

  tool(
    "update_event",
    { title: "Update event", description: "Change an event's name, day or notes.", inputSchema: z.object({ id: z.uuid(), changes: eventInput.patch }), annotations: WRITE },
    async ({ id, changes }) => text(await call("PATCH", `/events/${id}`, changes)),
  );

  tool(
    "delete_event",
    { title: "Delete event", description: "Delete an event. Programs built for it are kept.", inputSchema: idArg, annotations: DELETE },
    async ({ id }) => text(await call("DELETE", `/events/${id}`)),
  );

  tool("list_programs", { title: "Programs", description: "Training programs with their dates, phases and how many sessions are done.", annotations: READ }, async () =>
    text(await call("GET", "/programs")),
  );

  tool(
    "get_program",
    { title: "Program", description: "A program with every session and what is done.", inputSchema: idArg, annotations: READ },
    async ({ id }) => text(await call("GET", `/programs/${id}`)),
  );

  tool(
    "create_program",
    {
      title: "Create program",
      description:
        "Create a training program with all its sessions. Weeks count from 0; weekday 0 is Monday. Set startDay to put it on their calendar, so its last week holds the event.",
      inputSchema: programInput.create,
      annotations: WRITE,
    },
    async (args) => text(await call("POST", "/programs", args)),
  );

  tool(
    "create_starter_program",
    {
      title: "Create starter program",
      description: "Create a built-in program (5K, half marathon, marathon, strength meet), fitted to an event or starting on a day.",
      inputSchema: programInput.starter.extend({ starter: z.enum(STARTER_IDS) }),
      annotations: WRITE,
    },
    async ({ starter, ...body }) => text(await call("POST", `/programs/starters/${starter}`, body)),
  );

  tool(
    "update_program",
    {
      title: "Update program",
      description: "Replace a program and all its sessions. Read it first and send back every session, with its id, that should stay.",
      inputSchema: z.object({ id: z.uuid(), program: programInput.content }),
      annotations: WRITE,
    },
    async ({ id, program }) => text(await call("PUT", `/programs/${id}`, program)),
  );

  tool(
    "move_program",
    {
      title: "Move program",
      description: "Rename a program, change when it starts (null takes it off the calendar) or set its event.",
      inputSchema: z.object({ id: z.uuid(), changes: programInput.patch }),
      annotations: WRITE,
    },
    async ({ id, changes }) => text(await call("PATCH", `/programs/${id}`, changes)),
  );

  tool(
    "check_program_session",
    {
      title: "Tick program session",
      description: "Mark a program session done or not done, when there is no workout to log for it.",
      inputSchema: z.object({ programId: z.uuid(), sessionId: z.uuid(), done: z.boolean() }),
      annotations: WRITE,
    },
    async ({ programId, sessionId, done }) => text(await call("PUT", `/programs/${programId}/sessions/${sessionId}/done`, { done })),
  );

  tool(
    "delete_program",
    { title: "Delete program", description: "Delete a program. Workouts done from it are kept.", inputSchema: idArg, annotations: DELETE },
    async ({ id }) => text(await call("DELETE", `/programs/${id}`)),
  );

  tool("list_routines", { title: "Routines", description: "All routines with their items and schedules.", annotations: READ }, async () =>
    text(await call("GET", "/routines")),
  );

  tool(
    "get_routine",
    { title: "Routine", description: "A routine's tasks, templates and schedule.", inputSchema: idArg, annotations: READ },
    async ({ id }) => text(await call("GET", `/routines/${id}`)),
  );

  tool(
    "get_schedule",
    {
      title: "Schedule",
      description: "Scheduled routines day by day, with what was done. At most 62 days.",
      inputSchema: z.object({ from: routineInput.day, to: routineInput.day }),
      annotations: READ,
    },
    async ({ from, to }) => text(await call("GET", `/routines/schedule${q({ from, to })}`)),
  );

  tool(
    "create_routine",
    {
      title: "Create routine",
      description:
        "Create a routine: tasks, workout templates, supplements, water (litres), mood and weigh-ins in order, optionally scheduled on weekdays (0 = Monday) at a local time.",
      inputSchema: routineInput.create,
      annotations: WRITE,
    },
    async (args) => text(await call("POST", "/routines", args)),
  );

  tool(
    "update_routine",
    {
      title: "Update routine",
      description: "Replace a routine's name, notes, full item list and schedule. Read it first and keep what shouldn't change.",
      inputSchema: z.object({ id: z.uuid(), routine: routineInput.content }),
      annotations: WRITE,
    },
    async ({ id, routine }) => text(await call("PUT", `/routines/${id}`, routine)),
  );

  tool(
    "check_routine_item",
    {
      title: "Tick routine item",
      description:
        "Tick or untick a routine item for a day. Ticking a supplement, water, mood or weight item logs it; unticking removes it. Mood and weight items need `value` (-2 to 2, or kg).",
      inputSchema: z.object({
        routineId: z.uuid(),
        day: routineInput.day,
        itemId: z.uuid(),
        checked: z.boolean(),
        value: z.number().optional(),
      }),
      annotations: WRITE,
    },
    async ({ routineId, day, itemId, checked, value }) =>
      text(await call("PUT", `/routines/${routineId}/days/${day}/items/${itemId}`, { checked, value })),
  );

  tool(
    "delete_routine",
    { title: "Delete routine", description: "Delete a routine.", inputSchema: idArg, annotations: DELETE },
    async ({ id }) => text(await call("DELETE", `/routines/${id}`)),
  );

  // --- Supplements ---

  tool(
    "list_supplements",
    {
      title: "Supplements and medications",
      description: "The supplements and medications the person takes. `kind` keeps to one.",
      inputSchema: supplementInput.list,
      annotations: READ,
    },
    async ({ kind }) => text(await call("GET", `/supplements${q({ kind })}`)),
  );

  tool(
    "create_supplement",
    {
      title: "Add supplement or medication",
      description:
        "Add a supplement, or a medication with kind \"medication\", with an optional dose and unit (\"mg\", \"g\", \"IU\", \"tablets\"). Add it to a routine to schedule it.",
      inputSchema: supplementInput.create,
      annotations: WRITE,
    },
    async (args) => text(await call("POST", "/supplements", args)),
  );

  tool(
    "update_supplement",
    {
      title: "Update supplement",
      description: "Replace a supplement's or medication's name, dose, unit and notes. Leave kind out to keep it.",
      inputSchema: z.object({ id: z.uuid(), supplement: supplementInput.content }),
      annotations: WRITE,
    },
    async ({ id, supplement }) => text(await call("PUT", `/supplements/${id}`, supplement)),
  );

  tool(
    "delete_supplement",
    { title: "Delete supplement", description: "Delete a supplement or medication. It is also removed from routines.", inputSchema: idArg, annotations: DELETE },
    async ({ id }) => text(await call("DELETE", `/supplements/${id}`)),
  );

  tool(
    "get_supplement_intakes",
    { title: "Supplements and medications taken", description: "Doses taken between two days, newest first.", inputSchema: supplementInput.range, annotations: READ },
    async ({ from, to }) => text(await call("GET", `/supplements/intakes${q({ from, to })}`)),
  );

  tool(
    "log_supplement",
    {
      title: "Log supplement",
      description: "Log a serving taken, now or at `takenAt`.",
      inputSchema: supplementInput.intake,
      annotations: WRITE,
    },
    async (args) => text(await call("POST", "/supplements/intakes", args)),
  );

  tool(
    "delete_supplement_intake",
    { title: "Delete serving", description: "Delete a logged serving.", inputSchema: idArg, annotations: DELETE },
    async ({ id }) => text(await call("DELETE", `/supplements/intakes/${id}`)),
  );

  // --- Food ---

  tool(
    "search_foods",
    {
      title: "Search foods",
      description: "Find foods by words or barcode, with their servings. With neither, the foods the person logged most recently. mine \"true\" keeps to foods they added.",
      inputSchema: foodInput.search,
      annotations: READ,
    },
    async ({ q: words, barcode, mine, limit }) => text(await call("GET", `/foods${q({ q: words, barcode, mine, limit })}`)),
  );

  tool(
    "create_food",
    {
      title: "Create food",
      description: "Add a custom food. Nutrients per 100 g: energy in kcal, the rest in kg. Servings are named masses in kg. When the label gives no weight, set massUnknown with one serving and nutrients per serving.",
      inputSchema: foodInput.create,
      annotations: WRITE,
    },
    async (args) => text(await call("POST", "/foods", args)),
  );

  tool(
    "list_recipes",
    { title: "Recipes", description: "The person's recipes in their order, with nutrients per 100 g, the weight of one serving and how well it freezes (1 to 5).", inputSchema: z.object({}), annotations: READ },
    async () => text(await call("GET", "/recipes")),
  );

  tool(
    "get_recipe",
    { title: "Recipe", description: "A recipe with its ingredients and the amount of each.", inputSchema: idArg, annotations: READ },
    async ({ id }) => text(await call("GET", `/recipes/${id}`)),
  );

  tool(
    "create_recipe",
    {
      title: "Create recipe",
      description:
        "Build a recipe from foods (ids from search_foods), each with an amount in kg and, if entered that way, a serving name and count. Nutrients are worked out from the ingredients. Add the steps to make it, and the person can work through them as a checklist. Add the source (a link, cookbook or person) if known. Log it with log_food by its serving.",
      inputSchema: recipeInput.create,
      annotations: WRITE,
    },
    async (args) => text(await call("POST", "/recipes", args)),
  );

  tool(
    "update_recipe",
    {
      title: "Update recipe",
      description: "Replace a recipe's name, servings, cooked weight, full ingredient list, steps, source and freezer rating. Any of the last three left out stay as they are. Read it first and keep what shouldn't change.",
      inputSchema: z.object({ id: z.uuid(), recipe: recipeInput.content }),
      annotations: WRITE,
    },
    async ({ id, recipe }) => text(await call("PUT", `/recipes/${id}`, recipe)),
  );

  tool(
    "order_recipes",
    {
      title: "Order recipes",
      description: "Set the person's own order for their recipe list. Send every recipe id from list_recipes, in the new order.",
      inputSchema: recipeInput.order,
      annotations: WRITE,
    },
    async (args) => text(await call("PUT", "/recipes/order", args)),
  );

  tool(
    "delete_recipe",
    { title: "Delete recipe", description: "Delete a recipe. Food already logged keeps its copy.", inputSchema: idArg, annotations: DELETE },
    async ({ id }) => text(await call("DELETE", `/recipes/${id}`)),
  );

  tool(
    "import_history",
    {
      title: "Import training history",
      description:
        "Import workouts, templates and weigh-ins from fitness.md text (spec: https://github.com/1stplate/1stPlate/blob/main/docs/fitness-md.md) or a Strong or Hevy CSV export. Preview first with dryRun true: it lists problems by line and how each exercise name matched. Fix matches with `matches`, then import with dryRun false.",
      inputSchema: importInput.body.extend({ dryRun: z.boolean().default(true) }),
      annotations: WRITE,
    },
    async ({ dryRun, ...body }) => text(await call("POST", `/import${q({ dryRun: String(dryRun) })}`, body)),
  );

  tool("list_meals", { title: "Meals", description: "The meals food is logged under, in order.", annotations: READ }, async () =>
    text(await call("GET", "/meals")),
  );

  tool(
    "get_food_log",
    { title: "Food log", description: "Food eaten between two days, with calories and macros per entry.", inputSchema: foodLogInput.range, annotations: READ },
    async ({ from, to }) => text(await call("GET", `/food-log${q({ from, to })}`)),
  );

  tool(
    "log_food",
    {
      title: "Log food",
      description: "Log a food from search_foods: `quantity` of a serving (servingId), or a mass in kg (not for a food with massUnknown).",
      inputSchema: foodLogInput.food,
      annotations: WRITE,
    },
    async (args) => text(await call("POST", "/food-log", args)),
  );

  tool(
    "quick_add_food",
    {
      title: "Quick add",
      description: "Log calories without a food: a name and kcal, with protein, carbs and fat in kg if known.",
      inputSchema: foodLogInput.quick,
      annotations: WRITE,
    },
    async (args) => text(await call("POST", "/food-log", args)),
  );

  tool(
    "delete_food_log_entry",
    { title: "Delete food entry", description: "Delete a logged food.", inputSchema: idArg, annotations: DELETE },
    async ({ id }) => text(await call("DELETE", `/food-log/${id}`)),
  );

  // --- Workouts ---

  tool(
    "list_workouts",
    {
      title: "Workout history",
      description: "Past workouts, newest first. Page with `before` (the startedAt of the last one you have).",
      inputSchema: z.object({ before: z.iso.datetime({ offset: true }).optional(), limit: z.int().min(1).max(100).default(20) }),
      annotations: READ,
    },
    async ({ before, limit }) => text(await call("GET", `/workouts${q({ before, limit })}`)),
  );

  tool(
    "get_workout",
    { title: "Workout", description: "A workout with every exercise and set.", inputSchema: idArg, annotations: READ },
    async ({ id }) => text(await call("GET", `/workouts/${id}`)),
  );

  tool(
    "start_workout",
    {
      title: "Start workout",
      description: "Start a workout now, empty or from a template. Only one can be in progress.",
      inputSchema: workoutInput.start,
      annotations: WRITE,
    },
    async (args) => text(await call("POST", "/workouts", args)),
  );

  tool(
    "update_workout",
    {
      title: "Update workout",
      description: "Replace a workout's name, notes and full exercise list. Sets with completedAt are done. activeKcal sets calories burned (null = estimate). Read it first.",
      inputSchema: z.object({ id: z.uuid(), workout: workoutInput.content }),
      annotations: WRITE,
    },
    async ({ id, workout }) => text(await call("PUT", `/workouts/${id}`, workout)),
  );

  tool(
    "finish_workout",
    { title: "Finish workout", description: "Finish a workout in progress.", inputSchema: idArg.extend({ endedAt: z.iso.datetime({ offset: true }).optional() }), annotations: WRITE },
    async ({ id, endedAt }) => text(await call("POST", `/workouts/${id}/finish`, { endedAt })),
  );

  tool(
    "log_workout",
    {
      title: "Log past workout",
      description: "Record a workout that already happened, in one step. Every set needs completedAt.",
      inputSchema: z.object({
        workout: workoutInput.content.extend({ startedAt: z.iso.datetime({ offset: true }) }),
        endedAt: z.iso.datetime({ offset: true }),
      }),
      annotations: WRITE,
    },
    async ({ workout, endedAt }) => {
      const started = (await call("POST", "/workouts", { name: workout.name, startedAt: workout.startedAt })) as { id: string };
      try {
        await call("PUT", `/workouts/${started.id}`, workout);
        return text(await call("POST", `/workouts/${started.id}/finish`, { endedAt }));
      } catch (error) {
        // Don't leave a half-made workout in progress.
        await call("DELETE", `/workouts/${started.id}`).catch(() => {});
        throw error;
      }
    },
  );

  tool(
    "delete_workout",
    { title: "Delete workout", description: "Delete a workout, or discard the one in progress.", inputSchema: idArg, annotations: DELETE },
    async ({ id }) => text(await call("DELETE", `/workouts/${id}`)),
  );

  tool("get_strength", { title: "Strength", description: "Personal records and strength levels by lift.", annotations: READ }, async () =>
    text(await call("GET", "/strength")),
  );

  // --- Body, goals, nutrition, mood ---

  tool(
    "get_measurements",
    {
      title: "Measurements",
      description: "Logged values of one metric (body mass in kg, body fat as a fraction, sizes in m, VO2 max in mL/kg/min, resting heart rate in bpm, HRV in ms, water in L), newest first.",
      inputSchema: z.object({
        metric: z.enum(METRIC_NAMES),
        from: z.iso.datetime({ offset: true }).optional(),
        to: z.iso.datetime({ offset: true }).optional(),
        limit: z.int().min(1).max(500).default(30),
      }),
      annotations: READ,
    },
    async (args) => text(await call("GET", `/measurements${q(args)}`)),
  );

  tool(
    "log_measurement",
    { title: "Log measurement", description: "Record a measurement in SI units.", inputSchema: measurementInput.create, annotations: WRITE },
    async (args) => text(await call("POST", "/measurements", args)),
  );

  tool(
    "delete_measurement",
    { title: "Delete measurement", description: "Delete a measurement.", inputSchema: idArg, annotations: DELETE },
    async ({ id }) => text(await call("DELETE", `/measurements/${id}`)),
  );

  tool("get_goals", { title: "Goals", description: "Goals with progress, projected dates and status: on_track, off_track, at_risk, abandoned or achieved.", annotations: READ }, async () =>
    text(await call("GET", "/goals")),
  );

  tool(
    "create_goal",
    {
      title: "Create goal",
      description: "A body goal (metric target, optional pace per week), a blood marker goal (metric from list_blood_markers, target in its stored unit) or a lift goal (exercise record target).",
      inputSchema: z.object({ goal: goalInput.create }),
      annotations: WRITE,
    },
    async ({ goal }) => text(await call("POST", "/goals", goal)),
  );

  tool(
    "update_goal",
    { title: "Update goal", description: "Change a goal's target, date or pace.", inputSchema: z.object({ id: z.uuid(), changes: goalInput.patch }), annotations: WRITE },
    async ({ id, changes }) => text(await call("PATCH", `/goals/${id}`, changes)),
  );

  tool(
    "abandon_goal",
    { title: "Abandon goal", description: "Give up on a goal. It stays as history, and a new goal can be set on the same thing.", inputSchema: idArg, annotations: WRITE },
    async ({ id }) => text(await call("POST", `/goals/${id}/abandon`)),
  );

  tool(
    "delete_goal",
    { title: "Delete goal", description: "Delete a goal.", inputSchema: idArg, annotations: DELETE },
    async ({ id }) => text(await call("DELETE", `/goals/${id}`)),
  );

  tool(
    "list_blood_markers",
    {
      title: "Blood markers",
      description: "Markers a blood result can use, built-in and the person's own: metric, units (first is the stored one) and default range.",
      annotations: READ,
    },
    async () => text(await call("GET", "/blood/markers")),
  );

  tool("get_blood_work", { title: "Blood work", description: "Blood tests, newest first, with results and low/normal/high flags.", annotations: READ }, async () =>
    text(await call("GET", "/blood/draws")),
  );

  tool(
    "log_blood_work",
    { title: "Log blood work", description: "Add a blood test with its results.", inputSchema: z.object({ draw: bloodInput.draw }), annotations: WRITE },
    async ({ draw }) => text(await call("POST", "/blood/draws", draw)),
  );

  tool(
    "create_blood_marker",
    { title: "Create blood marker", description: "Add a marker that isn't built in, with its unit and optional normal range.", inputSchema: bloodInput.marker, annotations: WRITE },
    async (args) => text(await call("POST", "/blood/markers", args)),
  );

  tool(
    "delete_blood_work",
    { title: "Delete blood work", description: "Delete a blood test and its results.", inputSchema: idArg, annotations: DELETE },
    async ({ id }) => text(await call("DELETE", `/blood/draws/${id}`)),
  );

  tool("get_nutrition_target", { title: "Nutrition targets", description: "Daily calorie, macro and water targets.", annotations: READ }, async () =>
    text(await call("GET", "/nutrition/target")),
  );

  tool(
    "set_nutrition_target",
    {
      title: "Set nutrition targets",
      description: "Set daily targets either as grams (macros in kg) or as calories split by shares that add up to 1. Water in litres.",
      inputSchema: z.object({ target: nutritionInput.target }),
      annotations: WRITE,
    },
    async ({ target }) => text(await call("PUT", "/nutrition/target", target)),
  );

  tool(
    "get_calories_burned",
    {
      title: "Calories burned",
      description: "Active calories burned in workouts finished on a day, entered or estimated. They add to that day's calorie target.",
      inputSchema: nutritionInput.burned,
      annotations: READ,
    },
    async ({ day }) => text(await call("GET", `/nutrition/burned${q({ day })}`)),
  );

  tool(
    "get_expenditure",
    {
      title: "Trend weight and expenditure",
      description:
        "Trend weight (smoothed weigh-ins, kg, with kg a week) and energy expenditure: kcal a day to hold weight, from the last 4 weeks of food and weigh-ins. Null kcal says how many more food days and weigh-ins it needs.",
      inputSchema: z.object({}),
      annotations: READ,
    },
    async () => text(await call("GET", "/nutrition/expenditure")),
  );

  tool(
    "get_mood",
    {
      title: "Mood",
      description: "Daily mood check-ins (-2 to 2, with a note) between two days.",
      inputSchema: z.object({ from: moodInput.day, to: moodInput.day }),
      annotations: READ,
    },
    async ({ from, to }) => text(await call("GET", `/mood${q({ from, to })}`)),
  );

  tool(
    "log_mood",
    {
      title: "Log mood",
      description: "Record the mood check-in for a day (-2 = awful, 0 = okay, 2 = great).",
      inputSchema: moodInput.checkIn.extend({ day: moodInput.day }),
      annotations: WRITE,
    },
    async ({ day, ...body }) => text(await call("PUT", `/mood/${day}`, body)),
  );

  tool(
    "delete_mood",
    { title: "Delete mood", description: "Delete a day's mood check-in.", inputSchema: z.object({ day: moodInput.day }), annotations: DELETE },
    async ({ day }) => text(await call("DELETE", `/mood/${day}`)),
  );

  tool(
    "get_stress",
    {
      title: "Stress",
      description: "Daily stress check-ins (-2 to 2, with a note) between two days.",
      inputSchema: z.object({ from: stressInput.day, to: stressInput.day }),
      annotations: READ,
    },
    async ({ from, to }) => text(await call("GET", `/stress${q({ from, to })}`)),
  );

  tool(
    "log_stress",
    {
      title: "Log stress",
      description: "Record the stress check-in for a day (-2 = very low, 0 = moderate, 2 = very high).",
      inputSchema: stressInput.checkIn.extend({ day: stressInput.day }),
      annotations: WRITE,
    },
    async ({ day, ...body }) => text(await call("PUT", `/stress/${day}`, body)),
  );

  tool(
    "delete_stress",
    { title: "Delete stress", description: "Delete a day's stress check-in.", inputSchema: z.object({ day: stressInput.day }), annotations: DELETE },
    async ({ day }) => text(await call("DELETE", `/stress/${day}`)),
  );

  tool(
    "get_health_score",
    {
      title: "Health score",
      description: "The overall health score (0 to 100) with each part, fitness age against actual age, and both over 12 weeks. Null until three parts have data.",
      annotations: READ,
    },
    async () => text(await call("GET", "/health-score")),
  );

  tool(
    "get_sleep",
    {
      title: "Sleep",
      description: "Nights between two days, oldest first, with a score (0 to 100) and what made it up. A night belongs to the day the person woke up.",
      inputSchema: z.object({ from: sleepInput.day, to: sleepInput.day }),
      annotations: READ,
    },
    async ({ from, to }) => text(await call("GET", `/sleep${q({ from, to })}`)),
  );

  tool(
    "log_sleep",
    {
      title: "Log sleep",
      description: "Record a night's sleep under the day the person woke up, replacing any there. Times awake, deep and REM are in seconds; quality is 1 (awful) to 5 (great).",
      inputSchema: z.object({ day: sleepInput.day, night: sleepInput.night }),
      annotations: WRITE,
    },
    async ({ day, night }) => text(await call("PUT", `/sleep/${day}`, night)),
  );

  tool(
    "delete_sleep",
    { title: "Delete sleep", description: "Delete a night's sleep.", inputSchema: z.object({ day: sleepInput.day }), annotations: DELETE },
    async ({ day }) => text(await call("DELETE", `/sleep/${day}`)),
  );

  tool(
    "get_weekly_check_ins",
    {
      title: "Weekly check-ins",
      description: "Weekly check-ins between two days, oldest first. Each area has a score (1 to 10) and any sub-area scores.",
      inputSchema: z.object({ from: weeklyCheckInInput.day, to: weeklyCheckInInput.day }),
      annotations: READ,
    },
    async ({ from, to }) => text(await call("GET", `/weekly-check-ins${q({ from, to })}`)),
  );

  tool(
    "log_weekly_check_in",
    {
      title: "Log weekly check-in",
      description: `Record a weekly check-in for a day, replacing any that day. Score each area 1 to 10 with \`score\`, or its sub-areas with \`parts\`, not both. Areas: ${LIFE_AREAS_TEXT}.`,
      inputSchema: z.object({ day: weeklyCheckInInput.day, areas: weeklyCheckInInput.checkIn }),
      annotations: WRITE,
    },
    async ({ day, areas }) => text(await call("PUT", `/weekly-check-ins/${day}`, areas)),
  );

  tool(
    "delete_weekly_check_in",
    {
      title: "Delete weekly check-in",
      description: "Delete a day's weekly check-in.",
      inputSchema: z.object({ day: weeklyCheckInInput.day }),
      annotations: DELETE,
    },
    async ({ day }) => text(await call("DELETE", `/weekly-check-ins/${day}`)),
  );

  return tools;
}

/** The longest base64 a photo of the largest size makes. */
const MAX_BASE64 = Math.ceil(MAX_UPLOAD_BYTES / 3) * 4;
/** Largest MCP message: one photo as base64, with room for the message around it. */
export const MAX_MCP_BYTES = MAX_BASE64 + 64 * 1024;

const photoInput = z
  .object({
    url: z.string().max(4000).optional().describe("Direct https link to the image"),
    base64: z
      .string()
      .max(MAX_BASE64 + 100)
      .optional()
      .describe("The image file as base64"),
  })
  .refine((p) => Boolean(p.url) !== Boolean(p.base64), { message: "send url or base64, not both" });

/** Reading food photos, for MCP clients. The photo goes through the same scan endpoints as the app's. */
function photoTools(call: Call): CoachTool[] {
  const scan = (kind: "meal" | "label") => async (args: Record<string, unknown>) => {
    const { url, base64 } = args as z.output<typeof photoInput>;
    // Before downloading anything: only the person can turn scans on, in the app.
    const status = (await call("GET", "/scan")) as { available: boolean; enabled: boolean };
    if (!status.available) throw new Error("Photo scans aren't set up on this server.");
    if (!status.enabled) throw new Error("Photo scans are off. Ask the person to turn them on in 1stPlate, under Profile.");
    const bytes = url ? await downloadImage(url) : new Uint8Array(Buffer.from(base64!.replace(/^data:[^,]*,/, ""), "base64"));
    const form = new FormData();
    form.set("file", new Blob([bytes]), "photo");
    return text(await call("POST", `/scan/${kind}`, form));
  };
  return [
    {
      name: "scan_meal_photo",
      config: {
        title: "Scan meal photo",
        description: "List the foods in a meal photo, each with a guessed mass in kg and up to 3 matching foods. Logs nothing: check with the person, then log_food.",
        inputSchema: photoInput,
        annotations: SCAN,
      },
      run: scan("meal"),
    },
    {
      name: "scan_label_photo",
      config: {
        title: "Scan label photo",
        description: "Read a nutrition label photo into a draft food, per serving. Saves nothing: check with the person, then create_food (per 100 g).",
        inputSchema: photoInput,
        annotations: SCAN,
      },
      run: scan("label"),
    },
  ];
}

/** An MCP server for one user. */
export function coachServer(user: User, origin: string) {
  const server = new McpServer({ name: "1stplate", version: "1.0.0" }, { instructions: INSTRUCTIONS + PHOTO_INSTRUCTIONS });
  const call = apiAs(user, origin);
  for (const t of [...coachTools(call), ...photoTools(call)]) {
    // Tools without an input schema are called with no arguments.
    server.registerTool(t.name, t.config, ((args: Record<string, unknown>) => t.run(t.config.inputSchema ? args : {})) as never);
  }
  return server;
}
