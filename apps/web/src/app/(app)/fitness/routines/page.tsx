"use client";

import Link from "next/link";
import { PrimaryAction } from "@/components/primary-action";
import { ROUTINES_PATH } from "@/components/routine-editor";
import { RoutineList } from "@/components/routine-list";

export default function RoutinesPage() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Routines</h1>
        <PrimaryAction href={`${ROUTINES_PATH}/new`} label="New routine" short="New" />
      </div>
      <RoutineList workoutsOnly />
      <Link href={ROUTINES_PATH} className="text-sm font-medium text-accent">
        All routines, including checklists →
      </Link>
    </div>
  );
}
