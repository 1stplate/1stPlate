"use client";

import Link from "next/link";
import { use } from "react";
import { TemplateEditor } from "@/components/template-editor";
import { Button, ErrorText } from "@/components/ui";
import { useTemplate } from "@/lib/templates";
import { useCurrentWorkout, useStartWorkout, WorkoutInProgress } from "@/lib/workouts";

export default function TemplatePage({ params }: PageProps<"/fitness/templates/[id]">) {
  const { id } = use(params);
  const template = useTemplate(id);
  const current = useCurrentWorkout();
  const start = useStartWorkout();

  return (
    <div className="flex flex-col gap-4">
      <Link href="/fitness/workout" className="text-sm text-muted hover:text-foreground">
        ← Workout
      </Link>
      {template.isPending && <p className="text-sm text-muted">Loading…</p>}
      <ErrorText>{template.isError && "Could not load this template. Reload to try again."}</ErrorText>
      {template.data === null && <p className="text-sm text-muted">This template does not exist.</p>}
      {template.data && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">{template.data.name}</h1>
            <Button
              type="button"
              disabled={start.isPending || Boolean(current.data)}
              title={current.data ? "Finish the workout in progress first" : undefined}
              onClick={() => start.mutate({ templateId: id })}
            >
              Start workout
            </Button>
          </div>
          <ErrorText>
            {start.isError &&
              (start.error instanceof WorkoutInProgress
                ? "A workout is already in progress."
                : "Could not start the workout. Try again.")}
          </ErrorText>
          <TemplateEditor template={template.data} />
        </>
      )}
    </div>
  );
}
