import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

/** One routine, or null when the id is unknown or malformed. */
export function useRoutine(id: string) {
  return useQuery({
    queryKey: ["routines", id],
    queryFn: async () => {
      const res = await api.routines[":id"].$get({ param: { id } });
      if (res.ok) return res.json();
      // 400 is a malformed id in the URL; treat it like a missing routine.
      if ([400, 404].includes(res.status)) return null;
      throw new Error(`Request failed (${res.status})`);
    },
  });
}
