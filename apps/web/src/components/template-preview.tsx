"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { Button, ErrorText } from "@/components/ui";
import { planLabel, supersetFrom } from "@/lib/intervals";
import { useUnitSystem } from "@/lib/profile";
import { setsLabel } from "@/lib/template-sets";
import { TEMPLATES_PATH, useTemplate } from "@/lib/templates";

/** A template's exercises with their sets and reps, to read without opening the editor. */
export function TemplatePreview({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const template = useTemplate(id);
  const unit = useUnitSystem();
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-label={`${name} preview`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // The box fills the dialog, so a click on the dialog itself is on the backdrop.
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-line bg-background text-foreground shadow-lg backdrop:bg-black/50"
    >
      <div className="flex max-h-[80dvh] flex-col gap-4 p-5">
        <h2 className="text-lg font-semibold">{name}</h2>
        <div className="min-h-0 overflow-y-auto">
          {template.isPending && <p className="text-sm text-muted">Loading…</p>}
          <ErrorText>{template.isError && "Could not load this template. Try again."}</ErrorText>
          {template.data === null && <p className="text-sm text-muted">This template does not exist.</p>}
          {template.data?.exercises.length === 0 && <p className="text-sm text-muted">No exercises yet.</p>}
          {template.data && unit && (
            <ol className="flex flex-col divide-y divide-line">
              {template.data.exercises.map((e, i, all) => {
                const superset = e.supersetGroup !== null && [all[i - 1], all[i + 1]].some((x) => x?.supersetGroup === e.supersetGroup);
                const plan = supersetFrom(all, i).length > 0 && template.data!.supersets.find((s) => s.supersetGroup === e.supersetGroup);
                return (
                  <li key={e.id} className="flex flex-col gap-0.5 py-2.5">
                    <span className="font-medium">
                      {e.exercise.name}
                      {superset && <span className="ml-2 text-xs text-accent">Superset{plan && ` · ${planLabel(plan.intervals)}`}</span>}
                    </span>
                    <span className="text-sm text-muted">{setsLabel(e.sets, unit)}</span>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
        <div className="flex items-center justify-end gap-2">
          <Link href={`${TEMPLATES_PATH}/${id}`} onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-medium text-accent hover:bg-raised">
            Edit
          </Link>
          <Button type="button" variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </dialog>
  );
}
