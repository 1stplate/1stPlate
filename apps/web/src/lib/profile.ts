import { useQuery } from "@tanstack/react-query";
import { api, ok } from "@/lib/api";

export function useProfile() {
  return useQuery({
    queryKey: ["profile"],
    queryFn: async () => (await ok(api.profile.$get())).json(),
  });
}

/** The user's unit system, once the profile has loaded. */
export const useUnitSystem = () => useProfile().data?.unitSystem;
