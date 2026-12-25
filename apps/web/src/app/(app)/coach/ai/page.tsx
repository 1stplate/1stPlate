"use client";

import Link from "next/link";
import { AiSetup } from "@/components/ai-setup";
import { ErrorText, PageHeader } from "@/components/ui";
import { useCoachStatus } from "@/lib/coach";

/** Choose or change the AI that runs the coach. */
export default function AiPage() {
  const status = useCoachStatus();
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <PageHeader title="Your AI" eyebrow={<Link href="/coach">Coach</Link>} />
      {status.isPending && <p className="text-sm text-muted">Loading…</p>}
      <ErrorText>{status.isError && "Could not load this. Reload to try again."}</ErrorText>
      {status.data && <AiSetup status={status.data} />}
    </div>
  );
}
