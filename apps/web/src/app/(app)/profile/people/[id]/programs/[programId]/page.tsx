"use client";

import { use } from "react";
import { PersonProgram } from "@/components/person";

export default function Page({ params }: PageProps<"/profile/people/[id]/programs/[programId]">) {
  const { id, programId } = use(params);
  return (
    <div className="mx-auto w-full max-w-2xl">
      <PersonProgram id={id} programId={programId} />
    </div>
  );
}
