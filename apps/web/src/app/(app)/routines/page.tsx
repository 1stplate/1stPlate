"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { ErrorText } from "@/components/ui";
import { api, ok } from "@/lib/api";

type Routine = Awaited<ReturnType<typeof fetchRoutines>>[number];

const fetchRoutines = async () => (await ok(api.routines.$get())).json();

const arrow =
  "rounded-md px-2 py-1 text-sm text-zinc-600 hover:bg-zinc-100 disabled:opacity-30 dark:text-zinc-400 dark:hover:bg-zinc-800";

export default function RoutinesPage() {
  const queryClient = useQueryClient();
  const routines = useQuery({ queryKey: ["routines"], queryFn: fetchRoutines });

  const reorder = useMutation({
    mutationFn: (next: Routine[]) =>
      ok(api.routines.order.$put({ json: { ids: next.map((r) => r.id) } })),
    onMutate: (next) => queryClient.setQueryData(["routines"], next),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["routines"], exact: true }),
  });

  function move(index: number, by: -1 | 1) {
    const next = [...(routines.data ?? [])];
    const [item] = next.splice(index, 1);
    next.splice(index + by, 0, item);
    reorder.mutate(next);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Routines</h1>
        <Link
          href="/routines/new"
          className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
        >
          New routine
        </Link>
      </div>

      {routines.isPending && <p className="text-sm text-zinc-500">Loading routines…</p>}
      <ErrorText>{routines.isError && "Could not load routines. Reload to try again."}</ErrorText>
      <ErrorText>{reorder.isError && "Could not save the new order."}</ErrorText>
      {routines.data?.length === 0 && (
        <p className="text-sm text-zinc-500">
          No routines yet. A routine is a workout you repeat, like “Push day”: its exercises,
          sets and rest times, ready to start in one tap.
        </p>
      )}

      <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
        {routines.data?.map((r, i, all) => (
          <li key={r.id} className="flex items-center gap-2">
            <Link href={`/routines/${r.id}`} className="min-w-0 flex-1 py-3">
              <span className="font-medium">{r.name}</span>
              <span className="block truncate text-sm text-zinc-500">
                {r.exercises.length === 0 ? "No exercises" : r.exercises.join(", ")}
              </span>
            </Link>
            <button
              className={arrow}
              disabled={i === 0 || reorder.isPending}
              onClick={() => move(i, -1)}
              aria-label={`Move ${r.name} up`}
            >
              ↑
            </button>
            <button
              className={arrow}
              disabled={i === all.length - 1 || reorder.isPending}
              onClick={() => move(i, 1)}
              aria-label={`Move ${r.name} down`}
            >
              ↓
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
