"use client";

import Link from "next/link";
import { PrimaryAction } from "@/components/primary-action";
import { RoutineList } from "@/components/routine-list";

export default function RoutinesPage() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <Link href="/dashboard" className="text-sm text-muted hover:text-foreground">
        ← Dashboard
      </Link>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Routines</h1>
        <PrimaryAction href="/dashboard/routines/new" label="New routine" short="New" />
      </div>
      <RoutineList />
    </div>
  );
}
