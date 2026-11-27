"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { use } from "react";
import { RoutineEditor } from "@/components/routine-editor";
import { ErrorText } from "@/components/ui";
import { api } from "@/lib/api";

export default function RoutinePage({ params }: PageProps<"/fitness/routines/[id]">) {
  const { id } = use(params);
  const routine = useQuery({
    queryKey: ["routines", id],
    queryFn: async () => {
      const res = await api.routines[":id"].$get({ param: { id } });
      if (res.ok) return res.json();
      // 400 is a malformed id in the URL; treat it like a missing routine.
      if ([400, 404].includes(res.status)) return null;
      throw new Error(`Request failed (${res.status})`);
    },
  });

  return (
    <div className="flex flex-col gap-4">
      <Link href="/fitness/routines" className="text-sm text-muted hover:text-foreground">
        ← Routines
      </Link>
      {routine.isPending && <p className="text-sm text-muted">Loading…</p>}
      <ErrorText>{routine.isError && "Could not load this routine. Reload to try again."}</ErrorText>
      {routine.data === null && <p className="text-sm text-muted">This routine does not exist.</p>}
      {routine.data && (
        <>
          <h1 className="text-2xl font-semibold tracking-tight">{routine.data.name}</h1>
          <RoutineEditor routine={routine.data} />
        </>
      )}
    </div>
  );
}
