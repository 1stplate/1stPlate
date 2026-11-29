"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { TemplateEditor } from "@/components/template-editor";

export default function NewTemplatePage() {
  return (
    <div className="flex flex-col gap-4">
      <Link href="/fitness/workout" className="text-sm text-muted hover:text-foreground">
        ← Workout
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">New template</h1>
      <Suspense>
        <NewTemplate />
      </Suspense>
    </div>
  );
}

/** "?folder=<id>" puts the new template in that folder. */
function NewTemplate() {
  return <TemplateEditor folderId={useSearchParams().get("folder") ?? ""} />;
}
