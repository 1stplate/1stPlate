import Link from "next/link";
import { Sleep } from "@/components/sleep";
import { PageHeader } from "@/components/ui";

export default function SleepPage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <Link href="/readiness" className="text-sm text-muted hover:text-foreground">
        ← Readiness
      </Link>
      <PageHeader title="Sleep" />
      <Sleep />
    </div>
  );
}
