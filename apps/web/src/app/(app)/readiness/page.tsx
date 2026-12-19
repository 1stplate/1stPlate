"use client";

import { BloodWorkLink } from "@/components/blood";
import { CheckIns } from "@/components/mood";
import { SupplementsCard } from "@/components/supplements-card";
import { PageHeader } from "@/components/ui";
import { WeeklyCheckInLink } from "@/components/weekly-check-in";
import { useProfile } from "@/lib/profile";

export default function ReadinessPage() {
  const timeZone = useProfile().data?.timezone;
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-8">
      <PageHeader title="Readiness" />
      <WeeklyCheckInLink />
      <BloodWorkLink />
      <CheckIns />
      {timeZone && <SupplementsCard kind="medication" timeZone={timeZone} />}
    </div>
  );
}
