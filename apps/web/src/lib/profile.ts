import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { api, ok } from "@/lib/api";

export function useProfile() {
  return useQuery({
    queryKey: ["profile"],
    queryFn: async () => (await ok(api.profile.$get())).json(),
  });
}

/** The user's unit system, once the profile has loaded. */
export const useUnitSystem = () => useProfile().data?.unitSystem;

/** The unit the user weighs food in; grams until the profile has loaded. */
export const useFoodUnit = () => useProfile().data?.foodUnit ?? "g";

/**
 * Sign-up stashes the browser's time zone here when the account has no session yet because its
 * email still needs confirming. The app shell applies it on the first signed-in visit.
 */
export const PENDING_TIMEZONE_KEY = "1stplate:pending-timezone";

export function useApplyPendingTimezone() {
  const queryClient = useQueryClient();
  useEffect(() => {
    const timezone = localStorage.getItem(PENDING_TIMEZONE_KEY);
    if (!timezone) return;
    localStorage.removeItem(PENDING_TIMEZONE_KEY);
    api.profile
      .$patch({ json: { timezone } })
      .then(() => queryClient.invalidateQueries({ queryKey: ["profile"] }))
      .catch(() => {});
  }, [queryClient]);
}
