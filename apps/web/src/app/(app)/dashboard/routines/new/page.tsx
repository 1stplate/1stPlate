"use client";

import Link from "next/link";
import { RoutineEditor } from "@/components/routine-editor";

export default function NewRoutinePage() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <Link href="/dashboard/routines" className="text-sm text-muted hover:text-foreground">
        ← Routines
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">New routine</h1>
      <RoutineEditor />
    </div>
  );
}
