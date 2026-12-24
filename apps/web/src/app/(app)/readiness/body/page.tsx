import Link from "next/link";
import { MeasurementList } from "@/components/measurements";
import { PageHeader } from "@/components/ui";
import { SIZE_METRICS } from "@/lib/metrics";

export default function BodyPage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <Link href="/readiness" className="text-sm text-muted hover:text-foreground">
        ← Readiness
      </Link>
      <PageHeader title="Body" />
      <MeasurementList title="Measurements" metrics={["body_mass", "body_fat", ...SIZE_METRICS]} />
      <Link href="/profile/photos" className="text-sm font-medium text-accent">
        Progress photos →
      </Link>
    </div>
  );
}
