"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { PrimaryAction } from "@/components/primary-action";
import { TemplateLibrary } from "@/components/template-library";
import { WorkoutLogger } from "@/components/workout-logger";
import { ErrorText } from "@/components/ui";
import { WorkoutList } from "@/components/workout-list";
import { api, ok } from "@/lib/api";
import { useRememberedOpen } from "@/lib/collapsed";
import { useProfile } from "@/lib/profile";
import { useCurrentWorkout, useStartWorkout, WorkoutInProgress } from "@/lib/workouts";

export default function WorkoutPage() {
  const profile = useProfile();
  const current = useCurrentWorkout();

  if (current.isError || profile.isError) {
    return <ErrorText>Could not load your workout. Reload to try again.</ErrorText>;
  }
  if (!current.isSuccess || !profile.data) return <p className="text-sm text-muted">Loading…</p>;
  if (current.data) {
    return (
      <WorkoutLogger
        key={`${current.data.id} ${profile.data.unitSystem}`}
        workout={current.data}
        unit={profile.data.unitSystem}
        timeZone={profile.data.timezone}
        aside={<TemplateLibrary startable={false} />}
      />
    );
  }
  return <StartScreen timeZone={profile.data.timezone} />;
}

function StartScreen({ timeZone }: { timeZone: string }) {
  const start = useStartWorkout();
  const [open, toggleOpen] = useRememberedOpen("1stplate.recent-workouts-collapsed");
  const recent = useQuery({
    queryKey: ["workouts", "recent"],
    queryFn: async () => (await ok(api.workouts.$get({ query: { limit: "5" } }))).json(),
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">Workout</h1>
          <PrimaryAction
            label="Start an empty workout"
            disabled={start.isPending}
            onClick={() => start.mutate(undefined)}
          />
        </div>
        <ErrorText>
          {start.isError &&
            (start.error instanceof WorkoutInProgress
              ? "A workout is already in progress."
              : "Could not start the workout. Try again.")}
        </ErrorText>
      </div>

      <TemplateLibrary />

      <section className="flex flex-col gap-2">
        <h2>
          <button
            type="button"
            aria-expanded={open}
            onClick={toggleOpen}
            className="flex items-center gap-2 py-1 text-left font-medium"
          >
            <Icon name="chevron" size={16} className={`shrink-0 text-muted transition-transform ${open ? "rotate-90" : ""}`} />
            Recent workouts
          </button>
        </h2>
        {open && (
          <>
            {recent.isPending && <p className="text-sm text-muted">Loading…</p>}
            <ErrorText>{recent.isError && "Could not load recent workouts."}</ErrorText>
            {recent.data?.length === 0 && <p className="text-sm text-muted">Finished workouts show up here.</p>}
            {recent.data && recent.data.length > 0 && (
              <>
                <WorkoutList workouts={recent.data} timeZone={timeZone} exercises={false} />
                <Link href="/fitness/history" className="text-sm font-medium hover:underline">
                  All workouts →
                </Link>
              </>
            )}
          </>
        )}
      </section>
    </div>
  );
}
