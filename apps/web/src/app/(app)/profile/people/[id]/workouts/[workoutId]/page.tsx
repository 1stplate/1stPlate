"use client";

import { use } from "react";
import { PersonWorkout } from "@/components/person";

export default function Page({ params }: PageProps<"/profile/people/[id]/workouts/[workoutId]">) {
  const { id, workoutId } = use(params);
  return (
    <div className="mx-auto w-full max-w-2xl">
      <PersonWorkout id={id} workoutId={workoutId} />
    </div>
  );
}
