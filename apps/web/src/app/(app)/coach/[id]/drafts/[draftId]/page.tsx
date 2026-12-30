"use client";

import { use } from "react";
import { ProgramDraft } from "@/components/program-draft";

export default function Page({ params }: PageProps<"/coach/[id]/drafts/[draftId]">) {
  const { id, draftId } = use(params);
  return (
    <div className="mx-auto w-full max-w-2xl">
      <ProgramDraft key={draftId} chatId={id} id={draftId} />
    </div>
  );
}
