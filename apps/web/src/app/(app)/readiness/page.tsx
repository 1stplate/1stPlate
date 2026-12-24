"use client";

import { BloodWorkLink } from "@/components/blood";
import { CheckIns } from "@/components/mood";
import { HealthLink } from "@/components/health";
import { MeasurementLinks } from "@/components/measurements";
import { SleepLink } from "@/components/sleep";
import { SupplementsCard } from "@/components/supplements-card";
import { PageHeader } from "@/components/ui";
import { WeeklyCheckInLink } from "@/components/weekly-check-in";
import { useProfile } from "@/lib/profile";

export default function ReadinessPage() {
  const timeZone = useProfile().data?.timezone;
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-8">
      <PageHeader title="Readiness" />
      <HealthLink />
      <CheckIns />
      <SleepLink />
      <WeeklyCheckInLink />
      <section aria-label="Health" className="flex flex-col gap-4">
        <h2 className="text-base font-semibold">Health</h2>
        {timeZone && <SupplementsCard kind="medication" timeZone={timeZone} />}
        <MeasurementLinks />
        <BloodWorkLink />
      </section>
    </div>
  );
}
