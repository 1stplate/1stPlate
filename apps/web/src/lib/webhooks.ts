/**
 * Events a webhook can subscribe to. Shared by the server (which sends them)
 * and the UI (which lists them). `data` in each event is the API's response
 * to the change, or `{ id }` (or `{ day }`) for deletions.
 */
export const WEBHOOK_EVENTS = [
  { name: "workout.started", label: "Workout started" },
  { name: "workout.updated", label: "Workout changed", note: "Often, while logging" },
  { name: "workout.finished", label: "Workout finished" },
  { name: "workout.deleted", label: "Workout deleted" },
  { name: "template.created", label: "Template created" },
  { name: "template.updated", label: "Template changed" },
  { name: "template.deleted", label: "Template deleted" },
  { name: "program.created", label: "Program created" },
  { name: "program.updated", label: "Program changed" },
  { name: "program.deleted", label: "Program deleted" },
  { name: "event.created", label: "Event created" },
  { name: "event.updated", label: "Event changed" },
  { name: "event.deleted", label: "Event deleted" },
  { name: "routine.created", label: "Routine created" },
  { name: "routine.updated", label: "Routine changed" },
  { name: "routine.deleted", label: "Routine deleted" },
  { name: "routine.item_checked", label: "Routine item ticked or unticked" },
  { name: "measurement.created", label: "Measurement logged" },
  { name: "measurement.deleted", label: "Measurement deleted" },
  { name: "goal.created", label: "Goal created" },
  { name: "goal.updated", label: "Goal changed" },
  { name: "goal.deleted", label: "Goal deleted" },
  { name: "nutrition_target.updated", label: "Nutrition targets changed" },
  { name: "recipe.created", label: "Recipe created" },
  { name: "recipe.updated", label: "Recipe changed" },
  { name: "recipe.deleted", label: "Recipe deleted" },
  { name: "mood.logged", label: "Mood logged" },
  { name: "mood.deleted", label: "Mood deleted" },
  { name: "stress.logged", label: "Stress logged" },
  { name: "stress.deleted", label: "Stress deleted" },
  { name: "sleep.logged", label: "Sleep logged" },
  { name: "sleep.deleted", label: "Sleep deleted" },
  { name: "weekly_check_in.logged", label: "Weekly check-in logged" },
  { name: "weekly_check_in.deleted", label: "Weekly check-in deleted" },
  { name: "exercise.created", label: "Custom exercise created" },
  { name: "exercise.updated", label: "Custom exercise changed" },
  { name: "exercise.deleted", label: "Custom exercise deleted" },
  { name: "profile.updated", label: "Profile changed" },
] as const;

export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number]["name"];
