"use client";

import { BloodWorkLink } from "@/components/blood";
import { HealthLink } from "@/components/health";
import { Icon } from "@/components/icons";
import { MeasurementLinks } from "@/components/measurements";
import { CheckIns } from "@/components/mood";
import { SupplementsCard } from "@/components/supplements-card";
import { PageHeader } from "@/components/ui";
import { WeeklyCheckInLink } from "@/components/weekly-check-in";
import { useRememberedOpen } from "@/lib/collapsed";
import { useProfile } from "@/lib/profile";

export default function ReadinessPage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-8">
      <PageHeader title="Readiness" />
      <CheckIns />
      <Health />
    </div>
  );
}

/** Everything that isn't logged daily, and medications. Collapses like the check-ins above it. */
function Health() {
  const timeZone = useProfile().data?.timezone;
  const [open, toggle] = useRememberedOpen("1stplate:readiness-health-open");
  // Shows with the check-ins, once the profile says whether sections start open.
  if (!timeZone) return null;
  return (
    <section aria-label="Health" className="flex flex-col gap-4">
      <button type="button" aria-expanded={open} onClick={toggle} className="-my-1 flex min-h-9 items-center gap-2 text-left">
        <Icon name="chevron" size={16} className={`shrink-0 text-muted transition-transform ${open ? "rotate-90" : ""}`} />
        <h2 className="text-base font-semibold">Health</h2>
      </button>
      {open && (
        <>
          <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
            <HealthLink />
            <WeeklyCheckInLink />
            <MeasurementLinks />
            <BloodWorkLink />
          </div>
          <SupplementsCard kind="medication" timeZone={timeZone} />
        </>
      )}
    </section>
  );
}
