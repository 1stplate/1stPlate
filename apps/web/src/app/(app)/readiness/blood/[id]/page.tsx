"use client";

import Link from "next/link";
import { use } from "react";
import { BloodDrawForm } from "@/components/blood";
import { ErrorText, PageHeader } from "@/components/ui";
import { useBloodDraws } from "@/lib/blood-data";
import { formatDay } from "@/lib/goals";

export default function BloodTestPage({ params }: PageProps<"/readiness/blood/[id]">) {
  const { id } = use(params);
  const draws = useBloodDraws();
  const draw = draws.data?.find((d) => d.id === id);
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <Link href="/readiness/blood" className="text-sm text-muted hover:text-foreground">
        ← Blood work
      </Link>
      {draws.isPending && <p className="text-sm text-muted">Loading…</p>}
      <ErrorText>{draws.isError && "Could not load this blood test. Reload to try again."}</ErrorText>
      {draws.data && !draw && <p className="text-sm text-muted">This blood test does not exist.</p>}
      {draw && (
        <>
          <PageHeader title={`Blood test · ${formatDay(draw.day)}`} />
          <BloodDrawForm key={draw.id} draw={draw} />
        </>
      )}
    </div>
  );
}
