"use client";

import { CheckIns } from "@/components/mood";
import { PageHeader } from "@/components/ui";
import { WeeklyCheckInLink } from "@/components/weekly-check-in";

export default function RecoveryPage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-8">
      <PageHeader title="Recovery" />
      <WeeklyCheckInLink />
      <CheckIns />
    </div>
  );
}
