"use client";

import { PageHeader } from "@/components/ui";
import { WeeklyCheckIns } from "@/components/weekly-check-in";

export default function WeeklyCheckInPage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <PageHeader title="Weekly check-in" eyebrow="Readiness" />
      <WeeklyCheckIns />
    </div>
  );
}
