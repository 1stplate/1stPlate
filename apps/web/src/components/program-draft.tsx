"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ProgramEditor } from "@/components/program-editor";
import { SeasonBar } from "@/components/program-parts";
import { ProgramWeeks } from "@/components/program-weeks";
import { Button, ErrorText } from "@/components/ui";
import { useProgramDraft, useSaveDraft, useSettleChange } from "@/lib/coach";
import { formatDay } from "@/lib/goals";
import { PEOPLE_PATH } from "@/lib/people-data";
import { useProfile } from "@/lib/profile";

/** A program the AI drafted for a client: read it, change it, then assign or discard it. */
export function ProgramDraft({ chatId, id }: { chatId: string; id: string }) {
  const router = useRouter();
  const draft = useProgramDraft(id);
  const unit = useProfile().data?.unitSystem;
  const save = useSaveDraft(id);
  const settle = useSettleChange(chatId);
  const [editing, setEditing] = useState(false);
  const back = (
    <Link href={`/coach/${chatId}`} className="text-sm text-muted hover:text-foreground">
      ← Chat
    </Link>
  );
  if (draft.isError && !draft.data) return <ErrorText>Could not load this draft. Reload to try again.</ErrorText>;
  if (draft.data === null)
    return (
      <div className="flex flex-col gap-4">
        {back}
        <p className="text-sm text-muted">This draft does not exist.</p>
      </div>
    );
  if (!draft.data || !unit) return <p className="text-sm text-muted">Loading…</p>;
  const { program: p, client, status } = draft.data;

  if (editing)
    return (
      <div className="flex flex-col gap-6">
        {back}
        <ProgramEditor
          program={p}
          unit={unit}
          onDone={() => setEditing(false)}
          assigned={{ save: (program, onSuccess) => save.mutate(program, { onSuccess }), pending: save.isPending, failed: save.isError }}
        />
      </div>
    );

  return (
    <div className="flex flex-col gap-6">
      {back}
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">{p.name}</h1>
        <p className="text-sm text-muted">
          {p.weeks} {p.weeks === 1 ? "week" : "weeks"}
          {p.startDay ? `, starts ${formatDay(p.startDay)}` : ", no start date"}
        </p>
      </header>
      {status === "confirm" ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={settle.isPending}
              onClick={() => settle.mutate({ id, action: "confirm" }, { onSuccess: () => router.push(`${PEOPLE_PATH}/${client.id}`) })}
            >
              Assign to {client.name}
            </Button>
            <Button type="button" variant="secondary" disabled={settle.isPending} onClick={() => setEditing(true)}>
              Edit
            </Button>
            <Button
              type="button"
              variant="danger"
              disabled={settle.isPending}
              onClick={() => settle.mutate({ id, action: "decline" }, { onSuccess: () => router.push(`/coach/${chatId}`) })}
            >
              Discard
            </Button>
          </div>
          <p className="text-xs text-muted">Written by AI, so check it first. {client.name} sees nothing until you assign it.</p>
          <ErrorText>{settle.isError && "That didn't work. Try again."}</ErrorText>
        </div>
      ) : (
        <p className="text-sm text-muted">{status === "done" ? `Assigned to ${client.name}.` : "Discarded."}</p>
      )}
      {p.notes && <p className="text-sm whitespace-pre-line text-muted">{p.notes}</p>}
      {p.phases.length > 0 && <SeasonBar phases={p.phases} weeks={p.weeks} week={null} />}
      <ProgramWeeks program={p} unit={unit} />
    </div>
  );
}
