"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { ROUTINES_PATH } from "@/components/routine-editor";
import { ErrorText } from "@/components/ui";
import { api, ok } from "@/lib/api";
import { type RoutineSummary, routinesKey, useRoutines } from "@/lib/routines";
import { formatSchedule } from "@/lib/schedule";

const arrow =
  "rounded-md px-2 py-1 text-sm text-muted hover:bg-raised hover:text-foreground disabled:opacity-30";

/** The user's routines in their order, to open and reorder. */
export function RoutineList() {
  const queryClient = useQueryClient();
  const routines = useRoutines();

  const reorder = useMutation({
    mutationFn: (next: RoutineSummary[]) => ok(api.routines.order.$put({ json: { ids: next.map((r) => r.id) } })),
    onMutate: (next) => queryClient.setQueryData(routinesKey, next),
    onSettled: () => queryClient.invalidateQueries({ queryKey: routinesKey, exact: true }),
  });

  const shown = routines.data ?? [];

  function move(r: RoutineSummary, by: -1 | 1) {
    const next = [...shown];
    const a = next.indexOf(r);
    [next[a], next[a + by]] = [next[a + by], next[a]];
    reorder.mutate(next);
  }

  return (
    <>
      {routines.isPending && <p className="text-sm text-muted">Loading routines…</p>}
      <ErrorText>{routines.isError && "Could not load routines. Reload to try again."}</ErrorText>
      <ErrorText>{reorder.isError && "Could not save the new order."}</ErrorText>
      {routines.isSuccess && shown.length === 0 && (
        <p className="text-sm text-muted">
          No routines yet. A routine is a checklist you repeat, like a morning routine, and can include workout
          templates. Schedule it to see it on your timeline.
        </p>
      )}

      <ul className="glass-panel divide-y divide-line">
        {shown.map((r, i) => {
          const schedule = formatSchedule(r.schedule);
          const names = r.items.map((i) => i.name);
          return (
            <li key={r.id} className="flex items-center gap-2">
              <Link href={`${ROUTINES_PATH}/${r.id}`} className="min-w-0 flex-1 py-3">
                <span className="font-medium">{r.name}</span>
                {schedule && <span className="block text-sm text-accent">{schedule}</span>}
                <span className="block truncate text-sm text-muted">
                  {names.length === 0 ? "Empty" : names.join(", ")}
                </span>
              </Link>
              <button
                className={arrow}
                disabled={i === 0 || reorder.isPending}
                onClick={() => move(r, -1)}
                aria-label={`Move ${r.name} up`}
              >
                ↑
              </button>
              <button
                className={arrow}
                disabled={i === shown.length - 1 || reorder.isPending}
                onClick={() => move(r, 1)}
                aria-label={`Move ${r.name} down`}
              >
                ↓
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
