"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, ok } from "@/lib/api";
import { goalsKey } from "@/lib/goals";
import { ActionBar } from "./action-bar";
import { Button, ErrorText, Field, Input, Select } from "./ui";

const CONFIRMATION = "DELETE";

class InFuture extends Error {}

/** Refreshes everything worked out from past workouts. */
function useRefresh() {
  const queryClient = useQueryClient();
  return () => {
    for (const queryKey of [["workouts"], ["programs"], ["exercises"], ["strength"], goalsKey]) {
      void queryClient.invalidateQueries({ queryKey });
    }
  };
}

/** What can be done with the workouts selected in history. `onDone` leaves selecting. */
export function HistoryActions({ ids, onDone }: { ids: string[]; onDone: () => void }) {
  const [open, setOpen] = useState<"edit" | "delete" | "clear" | null>(null);
  const none = ids.length === 0;
  const close = () => setOpen(null);
  // Unticking the last workout closes what was open for it.
  if (none && (open === "edit" || open === "delete")) setOpen(null);

  return (
    <ActionBar>
      {open === "edit" ? (
        <EditForm ids={ids} onCancel={close} onDone={onDone} />
      ) : open ? (
        <DeleteForm key={open} ids={open === "clear" ? null : ids} onCancel={close} onDone={onDone} />
      ) : (
        <>
          <p className="w-full text-sm text-muted" aria-live="polite">
            {ids.length} selected
          </p>
          <Button type="button" disabled={none} onClick={() => setOpen("edit")}>
            Edit
          </Button>
          <Button type="button" variant="danger" disabled={none} onClick={() => setOpen("delete")}>
            Delete
          </Button>
          <Button type="button" variant="secondary" onClick={onDone}>
            Cancel
          </Button>
          <Button type="button" variant="danger" className="ml-auto" onClick={() => setOpen("clear")}>
            Clear all…
          </Button>
        </>
      )}
    </ActionBar>
  );
}

const countOf = (n: number) => (n === 1 ? "1 workout" : `${n} workouts`);

/** Renames the workouts, moves them by some days, or both. */
function EditForm({ ids, onCancel, onDone }: { ids: string[]; onCancel: () => void; onDone: () => void }) {
  const refresh = useRefresh();
  const [name, setName] = useState("");
  const [days, setDays] = useState("");
  const [direction, setDirection] = useState<"earlier" | "later">("earlier");
  const count = days.trim() === "" ? 0 : Number(days);
  const valid = Number.isInteger(count) && count >= 0 && count <= 3650 && (name.trim() !== "" || count > 0);
  const save = useMutation({
    mutationFn: async () => {
      const res = await api.workouts.edit.$post({
        json: { ids, name: name.trim() || undefined, moveDays: count ? (direction === "earlier" ? -count : count) : undefined },
      });
      // Thrown inside the route's transaction, so the typed client does not list it.
      if ((res.status as number) === 400) {
        const body = (await res.clone().json()) as { error?: unknown };
        if (body.error === "in_future") throw new InFuture();
      }
      return ok(Promise.resolve(res));
    },
    onSuccess: () => {
      refresh();
      onDone();
    },
  });

  return (
    <form
      className="flex w-full flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) save.mutate();
      }}
    >
      <p className="text-sm">Edit {countOf(ids.length)}. Blank fields stay as they are.</p>
      <Field label="New name">
        <Input value={name} maxLength={120} autoComplete="off" onChange={(e) => setName(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Move by days">
          <Input inputMode="numeric" value={days} placeholder="0" autoComplete="off" onChange={(e) => setDays(e.target.value)} />
        </Field>
        <Field label="Direction">
          <Select value={direction} onChange={(e) => setDirection(e.target.value as typeof direction)}>
            <option value="earlier">Earlier</option>
            <option value="later">Later</option>
          </Select>
        </Field>
      </div>
      <ErrorText>
        {save.isError &&
          (save.error instanceof InFuture ? "That would move a workout into the future." : "Could not save. Try again.")}
      </ErrorText>
      <div className="flex gap-2">
        <Button type="submit" disabled={!valid || save.isPending}>
          {save.isPending ? "Saving…" : "Save"}
        </Button>
        <Button type="button" variant="secondary" disabled={save.isPending} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Asks before deleting `ids`. Null means the whole history, which takes typing a word. */
function DeleteForm({ ids, onCancel, onDone }: { ids: string[] | null; onCancel: () => void; onDone: () => void }) {
  const refresh = useRefresh();
  const [typed, setTyped] = useState("");
  const ready = ids !== null || typed.trim().toUpperCase() === CONFIRMATION;
  const remove = useMutation({
    mutationFn: () => ok(api.workouts.delete.$post({ json: ids ? { ids } : { all: true } })),
    onSuccess: () => {
      refresh();
      onDone();
    },
  });

  return (
    <form
      className="flex w-full flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) remove.mutate();
      }}
    >
      <p className="text-sm">
        {ids ? `Delete ${countOf(ids.length)}?` : "Delete every finished workout, including ones not shown here?"} Their sets and records
        go too. This can&apos;t be undone.
      </p>
      {!ids && (
        <Field label={`Type ${CONFIRMATION} to confirm`}>
          <Input value={typed} autoComplete="off" onChange={(e) => setTyped(e.target.value)} />
        </Field>
      )}
      <ErrorText>{remove.isError && "Could not delete. Try again."}</ErrorText>
      <div className="flex gap-2">
        <Button type="submit" variant="danger" disabled={!ready || remove.isPending}>
          {remove.isPending ? "Deleting…" : ids ? "Yes, delete" : "Clear all history"}
        </Button>
        <Button type="button" variant="secondary" disabled={remove.isPending} onClick={onCancel}>
          Keep
        </Button>
      </div>
    </form>
  );
}
