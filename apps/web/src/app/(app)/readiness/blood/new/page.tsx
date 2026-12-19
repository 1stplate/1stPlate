"use client";

import Link from "next/link";
import { BloodDrawForm } from "@/components/blood";
import { PageHeader } from "@/components/ui";

export default function NewBloodTestPage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <Link href="/readiness/blood" className="text-sm text-muted hover:text-foreground">
        ← Blood work
      </Link>
      <PageHeader title="Add blood test" />
      <BloodDrawForm />
    </div>
  );
}
