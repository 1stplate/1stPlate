"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { use } from "react";
import { Icon } from "@/components/icons";
import { RoutineStatus } from "@/components/routine-status";
import { Button, ErrorText } from "@/components/ui";
import { api, ok } from "@/lib/api";
import { useProfile } from "@/lib/profile";
import { useRoutine } from "@/lib/routine-detail";
import { scheduleKey } from "@/lib/routines";
import { DAY_KEY, dayKey, formatClock, occurrenceStatus, weekdayOf, zonedInstant } from "@/lib/schedule";
import { useCurrentWorkout, useNow, useStartWorkout, WorkoutInProgress } from "@/lib/workouts";

type Checked = { day: string; checked: string[] };

/** A routine's checklist for one day: tick items off, or run its exercises as a workout. */
export default function RoutineDayPage({ params }: PageProps<"/dashboard/routines/[id]/[day]">) {
  const { id, day } = use(params);
  const valid = DAY_KEY.test(day) && !Number.isNaN(Date.parse(day));
  const routine = useRoutine(id);
  const profile = useProfile();
  const queryClient = useQueryClient();
  const now = useNow(60_000);
  const current = useCurrentWorkout();
  const start = useStartWorkout();

  const checksKey = ["routines", id, "days", day];
  const checks = useQuery({
    queryKey: checksKey,
    queryFn: async () => (await ok(api.routines[":id"].days[":day"].$get({ param: { id, day } }))).json(),
    enabled: valid && Boolean(routine.data),
  });

  const tick = useMutation({
    mutationFn: async ({ itemId, checked }: { itemId: string; checked: boolean }) =>
      (
        await ok(
          api.routines[":id"].days[":day"].items[":itemId"].$put({ param: { id, day, itemId }, json: { checked } }),
        )
      ).json(),
    onMutate: ({ itemId, checked }) => {
      const prev = queryClient.getQueryData<Checked>(checksKey);
      if (prev) {
        const rest = prev.checked.filter((x) => x !== itemId);
        queryClient.setQueryData<Checked>(checksKey, { ...prev, checked: checked ? [...rest, itemId] : rest });
      }
      return { prev };
    },
    onError: (_err, _vars, context) => {
      if (context?.prev) queryClient.setQueryData(checksKey, context.prev);
    },
    onSuccess: (data) => queryClient.setQueryData(checksKey, data),
    onSettled: () => queryClient.invalidateQueries({ queryKey: scheduleKey }),
  });

  if (!valid || routine.data === null) {
    return (
      <Shell>
        <p className="text-sm text-muted">This routine or day does not exist.</p>
      </Shell>
    );
  }
  if (routine.isError || checks.isError || profile.isError) {
    return (
      <Shell>
        <ErrorText>Could not load this checklist. Reload to try again.</ErrorText>
      </Shell>
    );
  }
  if (!routine.data || !checks.data || !profile.data) {
    return (
      <Shell>
        <p className="text-sm text-muted">Loading…</p>
      </Shell>
    );
  }

  const r = routine.data;
  const timeZone = profile.data.timezone;
  const today = dayKey(new Date(now), timeZone);
  const done = new Set(checks.data.checked);
  const total = r.items.length;
  const doneCount = r.items.filter((i) => done.has(i.id)).length;
  const scheduledToday = r.schedule && r.schedule.days.includes(weekdayOf(day)) ? r.schedule.time : null;
  const status = scheduledToday
    ? occurrenceStatus(
        { day, dueAt: zonedInstant(day, scheduledToday, timeZone).toISOString(), done: total > 0 && doneCount >= total },
        now,
        today,
      )
    : null;
  const openExercises = r.items.some((i) => i.kind === "exercise" && !done.has(i.id));
  const dayLabel =
    day === today
      ? "Today"
      : new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(
          new Date(`${day}T00:00:00Z`),
        );

  return (
    <Shell>
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{r.name}</h1>
          {status && <RoutineStatus status={status} />}
        </div>
        <p className="text-sm text-muted">
          {dayLabel}
          {scheduledToday && ` · ${formatClock(scheduledToday)}`} · {doneCount} of {total} done
        </p>
        {r.notes && <p className="mt-1 text-sm whitespace-pre-line">{r.notes}</p>}
      </div>

      {total === 0 && <p className="text-sm text-muted">Nothing in this routine yet.</p>}
      <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
        {r.items.map((item) => {
          const checked = done.has(item.id);
          const name = item.kind === "task" ? item.name : item.exercise.name;
          const note =
            item.kind === "task"
              ? item.notes
              : `${item.sets.length} ${item.sets.length === 1 ? "set" : "sets"}${item.notes ? ` · ${item.notes}` : ""}`;
          return (
            <li key={item.id}>
              <button
                type="button"
                role="checkbox"
                aria-checked={checked}
                onClick={() => tick.mutate({ itemId: item.id, checked: !checked })}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-raised"
              >
                <span
                  className={`flex size-6 shrink-0 items-center justify-center rounded-md border ${
                    checked ? "border-accent bg-accent text-on-accent" : "border-muted"
                  }`}
                >
                  {checked && <Icon name="check" size={16} strokeWidth={2.5} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`font-medium ${checked ? "text-muted line-through" : ""}`}>{name}</span>
                  {note && <span className="block text-sm text-muted">{note}</span>}
                </span>
                {item.kind === "exercise" && <Icon name="fitness" size={16} className="shrink-0 text-muted" />}
              </button>
            </li>
          );
        })}
      </ul>
      <ErrorText>{tick.isError && "Could not save that. Try again."}</ErrorText>

      {openExercises && (
        <div className="flex flex-col gap-2">
          <div>
            <Button
              type="button"
              disabled={start.isPending || Boolean(current.data)}
              onClick={() => start.mutate({ routineId: r.id, routineDay: day })}
            >
              Start workout
            </Button>
          </div>
          <p className="text-sm text-muted">
            {current.data
              ? "Finish the workout in progress first."
              : "Runs this routine’s exercises in the logger. Finishing ticks them off here."}
          </p>
          <ErrorText>
            {start.isError &&
              (start.error instanceof WorkoutInProgress
                ? "A workout is already in progress."
                : "Could not start the workout. Try again.")}
          </ErrorText>
        </div>
      )}

      <Link href={`/dashboard/routines/${r.id}`} className="text-sm font-medium text-accent">
        Edit routine →
      </Link>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <Link href="/dashboard" className="text-sm text-muted hover:text-foreground">
        ← Dashboard
      </Link>
      {children}
    </div>
  );
}
