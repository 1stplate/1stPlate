"use client";

import Link from "next/link";
import { use } from "react";
import { RoutineEditor } from "@/components/routine-editor";
import { ErrorText } from "@/components/ui";
import { useProfile } from "@/lib/profile";
import { useRoutine } from "@/lib/routine-detail";
import { dayKey } from "@/lib/schedule";

export default function RoutinePage({ params }: PageProps<"/dashboard/routines/[id]">) {
  const { id } = use(params);
  const routine = useRoutine(id);
  const timeZone = useProfile().data?.timezone;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <Link href="/dashboard/routines" className="text-sm text-muted hover:text-foreground">
        ← Routines
      </Link>
      {routine.isPending && <p className="text-sm text-muted">Loading…</p>}
      <ErrorText>{routine.isError && "Could not load this routine. Reload to try again."}</ErrorText>
      {routine.data === null && <p className="text-sm text-muted">This routine does not exist.</p>}
      {routine.data && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">{routine.data.name}</h1>
            {timeZone && (
              <Link
                href={`/dashboard/routines/${id}/${dayKey(new Date(), timeZone)}`}
                className="text-sm font-medium text-accent"
              >
                Today’s checklist →
              </Link>
            )}
          </div>
          <RoutineEditor routine={routine.data} />
        </>
      )}
    </div>
  );
}
