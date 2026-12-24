import "server-only";
import { z } from "zod";
import { WEBHOOK_EVENTS } from "@/lib/webhooks";
import { SCHEMA } from "./routes/_validate";

type Route = { method: string; path: string; handler: unknown };
type Recorded = { target: "json" | "query" | "param" | "form" | "header" | "cookie"; schema: z.ZodType };
type Doc = { summary: string; description?: string };

const BASE = "/api/v1";

/** What each endpoint does. Inputs come from the routes' own validators. */
const DOCS: Record<string, Doc> = {
  "GET /health": { summary: "Check the server is up" },
  "GET /me": { summary: "The account the token belongs to" },
  "GET /profile": { summary: "Profile: units, time zone, height, birth date, sex, hidden dashboard widgets" },
  "PATCH /profile": { summary: "Change profile fields" },

  "GET /exercises": { summary: "The whole exercise library (built-in and your own)" },
  "GET /exercises/recent": { summary: "Ids of the exercises in your latest workouts, most recent first" },
  "GET /exercises/{id}": { summary: "One exercise" },
  "GET /exercises/{id}/history": { summary: "Your sets of an exercise over time, with records" },
  "POST /exercises": { summary: "Create a custom exercise" },
  "PATCH /exercises/{id}": { summary: "Change a custom exercise", description: "`trackingType` is fixed once sets are logged (409)." },
  "DELETE /exercises/{id}": { summary: "Delete a custom exercise" },
  "DELETE /exercises/{id}/history": { summary: "Clear an exercise's history", description: "Removes it from every finished workout, with its sets. Workouts left empty are deleted. The workout in progress is untouched." },

  "GET /templates": { summary: "All workout templates and folders" },
  "GET /templates/{id}": { summary: "A template with exercises and target sets" },
  "POST /templates": { summary: "Create a template" },
  "PUT /templates/{id}": { summary: "Replace a template", description: "Exercises and sets left out are deleted." },
  "POST /templates/{id}/copy": { summary: "Duplicate a template" },
  "PUT /templates/{id}/folder": { summary: "Move a template into or out of a folder" },
  "PUT /templates/order": { summary: "Set the order of templates" },
  "DELETE /templates/{id}": { summary: "Delete a template", description: "Also removes it from routines." },
  "POST /templates/folders": { summary: "Create a folder" },
  "PUT /templates/folders/{id}": { summary: "Rename a folder" },
  "DELETE /templates/folders/{id}": { summary: "Delete a folder", description: "Its templates are kept, outside any folder." },

  "GET /routines": { summary: "All routines" },
  "GET /routines/{id}": { summary: "A routine with its items and schedule" },
  "GET /routines/schedule": { summary: "Scheduled routines day by day, with what was done (up to 62 days)" },
  "POST /routines": { summary: "Create a routine" },
  "PUT /routines/{id}": { summary: "Replace a routine", description: "Items left out are deleted." },
  "POST /routines/{id}/copy": { summary: "Duplicate a routine" },
  "PUT /routines/order": { summary: "Set the order of routines" },
  "GET /routines/{id}/days/{day}": { summary: "A routine on one day, with ticked items" },
  "PUT /routines/{id}/days/{day}/items/{itemId}": {
    summary: "Tick or untick a routine item for a day",
    description: "Ticking a supplement, water, mood or weight item logs it; unticking removes it. Mood and weight need `value` (-2 to 2, or kg).",
  },
  "DELETE /routines/{id}": { summary: "Delete a routine" },

  "GET /programs": { summary: "All training programs, with how much is done" },
  "GET /programs/{id}": { summary: "A program with its event, phases and sessions" },
  "GET /programs/schedule": { summary: "Program sessions day by day (up to 100 days)" },
  "GET /programs/starters": { summary: "The built-in programs" },
  "POST /programs/starters/{starter}": { summary: "Create a program from a built-in one", description: "Fitted to the event if given. 400 `too_soon` when the event is closer than its shortest version." },
  "POST /programs": { summary: "Create a program" },
  "PUT /programs/{id}": { summary: "Replace a program", description: "Sessions left out are deleted. Send ids back to keep what is done." },
  "PATCH /programs/{id}": { summary: "Rename a program, move its start, or set its event" },
  "PUT /programs/{id}/sessions/{sessionId}/done": { summary: "Tick or untick a session" },
  "DELETE /programs/{id}": { summary: "Delete a program", description: "Workouts done from it are kept." },

  "GET /events": { summary: "Events to train for, by date" },
  "POST /events": { summary: "Create an event" },
  "PATCH /events/{id}": { summary: "Change an event" },
  "DELETE /events/{id}": { summary: "Delete an event", description: "Programs built for it are kept." },

  "GET /workouts": { summary: "Workout history, newest first", description: "Page with `before`." },
  "GET /workouts/current": { summary: "The workout in progress, or null" },
  "GET /workouts/{id}": { summary: "A workout with every exercise and set" },
  "POST /workouts": { summary: "Start a workout, empty or from a template or program session", description: "Only one can be in progress." },
  "PUT /workouts/{id}": { summary: "Replace a workout's contents", description: "Sets with `completedAt` are done." },
  "POST /workouts/{id}/finish": { summary: "Finish a workout" },
  "PUT /workouts/{id}/energy": { summary: "Set a workout's calories burned, or null for the estimate" },
  "DELETE /workouts/{id}": { summary: "Delete a workout" },
  "POST /import": {
    summary: "Import training history",
    description:
      "From fitness.md (https://github.com/1stplate/1stPlate/blob/main/docs/fitness-md.md) or a Strong or Hevy CSV export. `dryRun=true` (the default) previews without writing. Workouts, templates and measurements already there are skipped.",
  },

  "GET /measurements": { summary: "Logged values of one metric, newest first" },
  "POST /measurements": { summary: "Log a measurement (SI units)" },
  "GET /measurements/latest": { summary: "The latest body, size and heart values, with the one before" },
  "DELETE /measurements/{id}": { summary: "Delete a measurement" },

  "GET /blood/markers": { summary: "Blood markers: built-in and your own" },
  "POST /blood/markers": { summary: "Add a blood marker" },
  "PATCH /blood/markers/{id}": { summary: "Rename a blood marker or change its range" },
  "DELETE /blood/markers/{id}": { summary: "Delete a blood marker and its results" },
  "GET /blood/draws": { summary: "Blood tests with results, newest first" },
  "GET /blood/draws/{id}": { summary: "One blood test" },
  "POST /blood/draws": { summary: "Add a blood test with results" },
  "PUT /blood/draws/{id}": { summary: "Replace a blood test and its results" },
  "DELETE /blood/draws/{id}": { summary: "Delete a blood test" },

  "GET /goals": { summary: "Goals with progress, projected dates and status" },
  "POST /goals": { summary: "Create a goal" },
  "PATCH /goals/{id}": { summary: "Change a goal" },
  "POST /goals/{id}/abandon": { summary: "Abandon a goal" },
  "DELETE /goals/{id}": { summary: "Delete a goal" },

  "GET /nutrition/target": { summary: "Daily calorie, macro and water targets" },
  "PUT /nutrition/target": { summary: "Set daily targets" },
  "GET /nutrition/burned": { summary: "Active calories burned in a day's workouts" },
  "GET /nutrition/expenditure": {
    summary: "Trend weight and energy expenditure",
    description: "Expenditure is what you'd eat to hold your weight, from the last 4 weeks of food and weigh-ins. Null, with what's missing, until there's enough.",
  },

  "GET /foods": { summary: "Search foods by words or barcode", description: "With neither, the foods you logged most recently." },
  "GET /foods/{id}": { summary: "One food with its servings" },
  "POST /foods": { summary: "Create a custom food", description: "Nutrients are per 100 g: kcal, the rest in kg." },
  "PUT /foods/{id}": { summary: "Replace a custom food", description: "Not for recipes: use PUT /recipes/{id}." },
  "DELETE /foods/{id}": { summary: "Delete a custom food", description: "Entries already logged keep their copy." },
  "POST /foods/{id}/servings": { summary: "Add your own serving to a food" },
  "DELETE /foods/{id}/servings/{servingId}": { summary: "Delete a serving you added" },
  "GET /recipes": { summary: "Your recipes", description: "Nutrients per 100 g, plus the weight of one serving." },
  "GET /recipes/{id}": { summary: "A recipe with its ingredients" },
  "POST /recipes": { summary: "Create a recipe", description: "A food made from other foods. Its nutrients are worked out from the ingredients; log it like any food." },
  "PUT /recipes/{id}": { summary: "Replace a recipe", description: "Ingredients left out are removed." },
  "DELETE /recipes/{id}": { summary: "Delete a recipe", description: "Entries already logged keep their copy." },
  "GET /meals": { summary: "Your meals, in order" },
  "PUT /meals": { summary: "Replace your meals", description: "Meals left out are removed." },
  "GET /food-log": { summary: "Food eaten between two days" },
  "POST /food-log": { summary: "Log a food or a quick add", description: "Nutrients are copied in, so later changes to the food leave it alone." },
  "PATCH /food-log/{id}": { summary: "Change an entry's meal, day or amount" },
  "DELETE /food-log/{id}": { summary: "Delete an entry" },
  "GET /supplements": { summary: "The supplements and medications a person takes", description: "`kind` keeps to one." },
  "POST /supplements": { summary: "Add a supplement or medication", description: "`kind` is \"supplement\" unless given." },
  "PUT /supplements/{id}": { summary: "Replace a supplement or medication", description: "Leave `kind` out to keep it." },
  "DELETE /supplements/{id}": { summary: "Delete a supplement or medication", description: "Also removes it from routines." },
  "GET /supplements/intakes": { summary: "Servings taken between two days" },
  "POST /supplements/intakes": { summary: "Log a serving" },
  "DELETE /supplements/intakes/{id}": { summary: "Delete a serving" },

  "GET /mood": { summary: "Mood check-ins between two days" },
  "PUT /mood/{day}": { summary: "Record a day's mood (-2 to 2)" },
  "DELETE /mood/{day}": { summary: "Delete a day's mood" },
  "GET /stress": { summary: "Stress check-ins between two days" },
  "PUT /stress/{day}": { summary: "Record a day's stress (-2 to 2)" },
  "DELETE /stress/{day}": { summary: "Delete a day's stress" },
  "GET /health-score": { summary: "Health score, what makes it up, and fitness age", description: "Null until at least three parts have data. `history` has one point a week for 12 weeks." },
  "GET /sleep": { summary: "Nights between two days, with scores", description: "A night belongs to the day the person woke up." },
  "PUT /sleep/{day}": { summary: "Record a night's sleep" },
  "DELETE /sleep/{day}": { summary: "Delete a night's sleep" },
  "GET /weekly-check-ins": { summary: "Weekly check-ins between two days" },
  "PUT /weekly-check-ins/{day}": { summary: "Record a weekly check-in (1 to 10 per area)" },
  "DELETE /weekly-check-ins/{day}": { summary: "Delete a weekly check-in" },

  "GET /photos": { summary: "Progress photos" },
  "POST /photos": { summary: "Upload a progress photo (multipart form)" },
  "PATCH /photos/{id}": { summary: "Change a photo's day or pose" },
  "DELETE /photos/{id}": { summary: "Delete a photo" },
  "GET /photos/{id}/image": { summary: "A photo's image" },
  "GET /photos/archive": { summary: "Every photo as a zip" },
  "GET /scan": { summary: "Whether food photo scans are on, and today's usage" },
  "POST /scan/label": { summary: "Read a nutrition label photo into a draft food (multipart form)" },
  "POST /scan/meal": { summary: "Read a meal photo into foods to log (multipart form)", description: "Each item has a guessed mass and up to 3 foods that may match. `label` is a draft food when a nutrition label could be read." },

  "GET /strength": { summary: "Personal records and strength levels" },
  "POST /strength/reviews": { summary: "Upload a lift video for review (video body)" },
  "DELETE /strength/reviews/{id}": { summary: "Delete a lift review" },

  "GET /plan": { summary: "Your plan and what it includes" },

  "GET /webhooks": { summary: "Your webhooks" },
  "POST /webhooks": { summary: "Add a webhook", description: "The response holds the signing secret. It is shown only once." },
  "PATCH /webhooks/{id}": { summary: "Change a webhook" },
  "DELETE /webhooks/{id}": { summary: "Delete a webhook" },
  "POST /webhooks/{id}/test": { summary: "Send a test event" },
  "GET /webhooks/{id}/deliveries": { summary: "Recent deliveries and their results" },

  "GET /notifications": { summary: "Notification settings and devices", description: "`publicKey` is null when this server has notifications off." },
  "PATCH /notifications/settings": { summary: "Change when notifications are sent" },
  "POST /notifications/devices": { summary: "Add a device (a browser Push API subscription)" },
  "POST /notifications/devices/replace": { summary: "Move a device to the new push address its browser gave it" },
  "POST /notifications/devices/remove": { summary: "Remove a device by its endpoint" },
  "DELETE /notifications/devices/{id}": { summary: "Remove a device" },
  "POST /notifications/test": { summary: "Send a test notification to every device" },

  "GET /coach": { summary: "AI coach: whether it is available and on, and today's messages", description: "A `today.limit` of 0 means the plan doesn't include it on this instance." },
  "PUT /coach": { summary: "Turn the AI coach on or off", description: "While on, messages and the data the coach reads go to the AI model." },
  "GET /coach/chats": { summary: "Coach chats, newest first" },
  "POST /coach/chats": { summary: "Start a chat" },
  "DELETE /coach/chats": { summary: "Delete every chat for good" },
  "GET /coach/chats/{id}": { summary: "A chat: your messages and the coach's replies, with the changes it made" },
  "DELETE /coach/chats/{id}": { summary: "Delete a chat for good" },
  "POST /coach/chats/{id}/messages": {
    summary: "Send a message",
    description: "The reply streams as server-sent events: `text` (a piece of the reply), `tool` (it is reading something), `change` (it changed your data), `error` and `done`. 409 while it is still answering the last one.",
  },
  "POST /coach/changes/{id}/undo": { summary: "Undo a change the coach made" },
  "POST /coach/changes/{id}/confirm": { summary: "Confirm a delete the coach asked for" },
  "POST /coach/changes/{id}/decline": { summary: "Decline a delete the coach asked for" },
  "GET /ai-key": { summary: "Your own AI key: provider, model and its last 4 characters", description: "The key itself is never returned." },
  "PUT /ai-key": { summary: "Save your own AI key", description: "Used for the coach and photo scans in place of this instance's, with no daily limit. Checked with the provider first: 422 `key_rejected` or `unreachable` when it doesn't work." },
  "DELETE /ai-key": { summary: "Remove your own AI key" },
};

/** Endpoints left out of the public description: the admin area, internal jobs, and signed-in-only screens. */
const HIDDEN = /^\/(admin|cron|account|connections|people)(\/|$)|^\/plan\/license$/;

/** Hono wraps a handler when its sub-app has its own error handler; the original is kept on it. */
function recordedOn(handler: unknown): Recorded | undefined {
  let h = handler as Record<string | symbol, unknown> | undefined;
  for (let i = 0; h && i < 5; i++) {
    if (h[SCHEMA]) return h[SCHEMA] as Recorded;
    h = h.__COMPOSED_HANDLER as Record<string | symbol, unknown> | undefined;
  }
  return undefined;
}

const toOpenApiPath = (path: string) => path.replace(/:([A-Za-z]+)/g, "{$1}");

const jsonSchema = (schema: z.ZodType) => {
  const js = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }) as Record<string, unknown>;
  delete js.$schema;
  return js;
};

/** Path or query parameters from an object schema. */
function parameters(where: "path" | "query", schema: z.ZodType) {
  const js = jsonSchema(schema) as { properties?: Record<string, unknown>; required?: string[] };
  return Object.entries(js.properties ?? {}).map(([name, s]) => ({
    name,
    in: where,
    required: where === "path" || (js.required ?? []).includes(name),
    schema: s,
  }));
}

/** The OpenAPI 3.1 description of `/api/v1`, read off the routes. */
export function openApiSpec(routes: Route[], serverUrl: string) {
  const ops = new Map<string, { method: string; path: string; recorded: Recorded[] }>();
  for (const r of routes) {
    if (r.method === "ALL" || !r.path.startsWith(BASE)) continue;
    const path = toOpenApiPath(r.path.slice(BASE.length) || "/");
    if (HIDDEN.test(path)) continue;
    const key = `${r.method} ${path}`;
    const op = ops.get(key) ?? { method: r.method, path, recorded: [] };
    const recorded = recordedOn(r.handler);
    if (recorded) op.recorded.push(recorded);
    ops.set(key, op);
  }

  const paths: Record<string, Record<string, unknown>> = {};
  for (const [key, { method, path, recorded }] of ops) {
    const doc = DOCS[key] ?? { summary: key };
    const tag = path.split("/")[1] || "general";
    const params = recorded.flatMap((v) =>
      v.target === "param" ? parameters("path", v.schema) : v.target === "query" ? parameters("query", v.schema) : [],
    );
    // A path parameter without a validator still has to be declared.
    for (const name of path.match(/\{(\w+)\}/g) ?? []) {
      const n = name.slice(1, -1);
      if (!params.some((p) => p.in === "path" && p.name === n)) params.push({ name: n, in: "path", required: true, schema: { type: "string" } });
    }
    const json = recorded.find((v) => v.target === "json");
    const open = path === "/health";
    paths[path] ??= {};
    paths[path][method.toLowerCase()] = {
      operationId: `${method.toLowerCase()}${path.replace(/\{(\w+)\}/g, "By-$1").replace(/[^A-Za-z0-9]+(.)?/g, (_m, c: string | undefined) => (c ?? "").toUpperCase())}`,
      tags: [tag],
      summary: doc.summary,
      ...(doc.description && { description: doc.description }),
      ...(params.length > 0 && { parameters: params }),
      ...(json && { requestBody: { required: true, content: { "application/json": { schema: jsonSchema(json.schema) } } } }),
      ...(open && { security: [] }),
      responses: {
        "200": { description: "OK. JSON." },
        ...(method === "POST" && { "201": { description: "Created. JSON." } }),
        "400": { description: "The request didn't pass validation." },
        ...(!open && { "401": { description: "Missing or unknown token." } }),
        "404": { description: "Not found, or not yours." },
        "429": { description: "Too many requests. Wait for `Retry-After` seconds." },
      },
    };
  }

  return {
    openapi: "3.1.0",
    info: {
      title: "1stPlate API",
      version: "1",
      description:
        "Everything the 1stPlate app does goes through this API. Authenticate with a personal access token from Profile → Connections: `Authorization: Bearer 1sp_…`. Units are SI (kg, m, s, L). Days are YYYY-MM-DD in the account's time zone.",
    },
    servers: [{ url: new URL(BASE, serverUrl).toString() }],
    security: [{ token: [] }],
    components: { securitySchemes: { token: { type: "http", scheme: "bearer", description: "Personal access token (1sp_…)" } } },
    paths: Object.fromEntries(Object.entries(paths).sort(([a], [b]) => a.localeCompare(b))),
    webhooks: Object.fromEntries(
      [...WEBHOOK_EVENTS, { name: "ping", label: "Test event, sent from the Test button" }].map((e) => [
        e.name,
        {
          post: {
            summary: e.label,
            description:
              "Signed with the webhook's secret: the `1stPlate-Signature` header is `t=<unix seconds>,v1=<hex HMAC-SHA256 of \"<t>.<raw body>\">`. Answer with any 2xx within 10 seconds; failures are retried after 1, 5, 30, 120 and 720 minutes.",
            parameters: [
              { name: "1stPlate-Event", in: "header", required: true, schema: { type: "string", const: e.name } },
              { name: "1stPlate-Delivery", in: "header", required: true, schema: { type: "string", format: "uuid" } },
              { name: "1stPlate-Signature", in: "header", required: true, schema: { type: "string" } },
            ],
            requestBody: {
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["id", "event", "createdAt", "data"],
                    properties: {
                      id: { type: "string", format: "uuid", description: "Same as 1stPlate-Delivery; the same on retries." },
                      event: { type: "string", const: e.name },
                      createdAt: { type: "string", format: "date-time" },
                      data: { description: "The API's response to the change, or `{ id }` (`{ day }` for mood, stress, sleep and weekly check-ins) for deletions." },
                    },
                  },
                },
              },
            },
            responses: { "200": { description: "Received." } },
          },
        },
      ]),
    ),
  };
}
