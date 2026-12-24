"use client";

import { ProgramEditor } from "@/components/program-editor";
import { useProfile } from "@/lib/profile";

export default function NewProgramPage() {
  const unit = useProfile().data?.unitSystem;
  if (!unit) return <p className="text-sm text-muted">Loading…</p>;
  return <ProgramEditor unit={unit} />;
}
