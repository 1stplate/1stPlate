import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, ok } from "@/lib/api";
import { useProfile } from "@/lib/profile";

/** Dashboard widgets in page order. Keep the ids in step with `DASHBOARD_WIDGETS` in `server/routes/profile.ts`. */
export const WIDGETS = [
  { id: "check-in", name: "Weekly check-in", note: "Shows when your check-in is due" },
  { id: "routines", name: "Routines", note: "Today's routines" },
  { id: "goals", name: "Goals", note: "Progress toward your goals" },
  { id: "training", name: "Training", note: "Workouts and sets this week" },
  { id: "body", name: "Body", note: "Weight, body fat and weigh-ins" },
  { id: "calories", name: "Calories", note: "Today's food against your target" },
  { id: "water", name: "Water", note: "Today's water" },
  { id: "mood", name: "Mood", note: "Log today's mood" },
  { id: "stress", name: "Stress", note: "Log today's stress" },
  { id: "recovery", name: "Recovery", note: "Mood and stress together" },
  { id: "timeline", name: "Timeline", note: "Recent workouts and routines" },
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
