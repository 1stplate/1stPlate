"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { use, useState } from "react";
import { WorkoutLogger } from "@/components/workout-logger";
import { ErrorText } from "@/components/ui";
import { WorkoutSummary } from "@/components/workout-summary";
import { api } from "@/lib/api";
import { useProfile } from "@/lib/profile";

export default function PastWorkoutPage({ params }: PageProps<"/fitness/history/[id]">) {
  const { id } = use(params);
  const profile = useProfile();
  // Opens read-only; editing is a deliberate step with its own banner.
  const [editing, setEditing] = useState(false);
  const workout = useQuery({
    queryKey: ["workouts", id],
    queryFn: async () => {
      const res = await api.workouts[":id"].$get({ param: { id } });
      if (res.ok) return res.json();
      // 400 is a malformed id in the URL; treat it like a missing workout.
      if ([400, 404].includes(res.status)) return null;
      throw new Error(`Request failed (${res.status})`);
    },
    // The editor keeps its own draft; refetching would not change what it shows.
    staleTime: Infinity,
  });

  return (
    <div className="flex flex-col gap-4">
      <Link href="/fitness/history" className="text-sm text-muted hover:text-foreground">
        ← History
      </Link>
      {(workout.isPending || profile.isPending) && <p className="text-sm text-muted">Loading…</p>}
      <ErrorText>{(workout.isError || profile.isError) && "Could not load this workout. Reload to try again."}</ErrorText>
      {workout.data === null && <p className="text-sm text-muted">This workout does not exist.</p>}
      {workout.data && !workout.data.endedAt && (
        <p className="text-sm text-muted">
          This workout is still in progress. <Link href="/fitness/workout" className="underline">Open it</Link>
        </p>
      )}
      {workout.data?.endedAt &&
        profile.data &&
        (editing ? (
          <WorkoutLogger
            key={`${workout.data.id} ${profile.data.unitSystem}`}
            workout={workout.data}
            unit={profile.data.unitSystem}
            timeZone={profile.data.timezone}
            onDoneEditing={() => setEditing(false)}
          />
        ) : (
          <WorkoutSummary
            workout={workout.data}
            unit={profile.data.unitSystem}
            timeZone={profile.data.timezone}
            onEdit={() => setEditing(true)}
          />
        ))}
    </div>
  );
}
