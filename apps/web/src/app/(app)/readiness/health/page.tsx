import Link from "next/link";
import { HealthScore } from "@/components/health";
import { PageHeader } from "@/components/ui";

export default function HealthPage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <Link href="/readiness" className="text-sm text-muted hover:text-foreground">
        ← Readiness
      </Link>
      <PageHeader title="Health score" />
      <HealthScore />
    </div>
  );
}
