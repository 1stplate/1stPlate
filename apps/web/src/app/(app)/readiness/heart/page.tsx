import Link from "next/link";
import { Vo2Card } from "@/components/heart";
import { MeasurementList } from "@/components/measurements";
import { PageHeader } from "@/components/ui";
import { HEART_METRICS } from "@/lib/metrics";

export default function HeartPage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <Link href="/readiness" className="text-sm text-muted hover:text-foreground">
        ← Readiness
      </Link>
      <PageHeader title="Heart" />
      <Vo2Card />
      <MeasurementList title="Readings" metrics={HEART_METRICS} />
      <p className="text-xs text-muted">
        VO2 max is compared with treadmill tests from the FRIEND registry (Kaminsky et al., 2015). Runs are converted with Daniels and Gilbert&apos;s
        formula. Both are guides, not medical advice.
      </p>
    </div>
  );
}
