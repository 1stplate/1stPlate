import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, ok } from "@/lib/api";
import { useProfile } from "@/lib/profile";

/** Dashboard widgets in page order. Keep the ids in step with `DASHBOARD_WIDGETS` in `server/routes/profile.ts`. */
export const WIDGETS = [
  { id: "health", name: "Health score", note: "Your score and fitness age" },
  { id: "check-in", name: "Weekly check-in", note: "Shows when your check-in is due" },
  { id: "program", name: "Program", note: "Today's session and your next event" },
  { id: "routines", name: "Routines", note: "Today's routines" },
  { id: "goals", name: "Goals", note: "Progress toward your goals" },
  { id: "training", name: "Training", note: "Workouts and sets this week" },
  { id: "body", name: "Body", note: "Weight, body fat and weigh-ins" },
  { id: "calories", name: "Calories", note: "Today's food against your target" },
  { id: "water", name: "Water", note: "Today's water" },
  { id: "mood", name: "Mood", note: "Log today's mood" },
  { id: "stress", name: "Stress", note: "Log today's stress" },
  { id: "recovery", name: "Readiness", note: "Mood and stress together" },
  { id: "sleep", name: "Sleep", note: "Last night's score" },
  { id: "blood", name: "Blood work", note: "Your latest blood test" },
  { id: "timeline", name: "Timeline", note: "Recent workouts and routines" },
  { id: "calendar", name: "Calendar", note: "Workouts and routines by month" },
] as const;

export type WidgetId = (typeof WIDGETS)[number]["id"];

/** Which widgets are on, once the profile has loaded. */
export function useDashboardWidgets() {
  const hidden = useProfile().data?.dashboardHidden;
  if (!hidden) return undefined;
  const off = new Set(hidden);
  return (id: WidgetId) => !off.has(id);
}

/** Saves the hidden list. Shows the change straight away; puts it back if the save fails. */
export function useSaveDashboard() {
  const queryClient = useQueryClient();
  type Profile = ReturnType<typeof useProfile>["data"];
  return useMutation({
    mutationFn: async (dashboardHidden: WidgetId[]) => (await ok(api.profile.$patch({ json: { dashboardHidden } }))).json(),
    onMutate: async (dashboardHidden) => {
      await queryClient.cancelQueries({ queryKey: ["profile"] });
      const previous = queryClient.getQueryData<Profile>(["profile"]);
      if (previous) queryClient.setQueryData(["profile"], { ...previous, dashboardHidden });
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(["profile"], context.previous);
    },
    onSuccess: (data) => queryClient.setQueryData(["profile"], data),
  });
}

/** How far back and ahead the dashboard timeline reaches, in days. */
export const TIMELINE_BACK = [
  { days: 0, label: "Today" },
  { days: 2, label: "3 days" },
  { days: 6, label: "Week" },
  { days: 13, label: "2 weeks" },
] as const;
export const TIMELINE_AHEAD = [
  { days: 0, label: "Nothing ahead" },
  { days: 1, label: "Tomorrow" },
  { days: 7, label: "Next week" },
] as const;

const RANGE_KEY = "1stplate:timeline-range";

/** The timeline's range, remembered on this device. Starts at 3 days back, nothing ahead. */
export function useTimelineRange() {
  const [range, setRange] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(RANGE_KEY) ?? "null");
      const back = TIMELINE_BACK.find((o) => o.days === saved?.back)?.days;
      const ahead = TIMELINE_AHEAD.find((o) => o.days === saved?.ahead)?.days;
      return { back: back ?? 2, ahead: ahead ?? 0 };
    } catch {
      return { back: 2, ahead: 0 };
    }
  });
  const change = (next: Partial<typeof range>) => {
    const value = { ...range, ...next };
    setRange(value);
    try {
      localStorage.setItem(RANGE_KEY, JSON.stringify(value));
    } catch {
      // Storage blocked: it just won't be remembered.
    }
  };
  return [range, change] as const;
}
