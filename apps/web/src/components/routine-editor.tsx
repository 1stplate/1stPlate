"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { InferRequestType, InferResponseType } from "hono/client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, ErrorText, Field, Input, Select } from "@/components/ui";
import { api, ok } from "@/lib/api";
import { routinesKey, scheduleKey } from "@/lib/routines";
import { DAY_LETTERS } from "@/lib/schedule";
import { TEMPLATES_PATH, useTemplates } from "@/lib/templates";

export type RoutineDetail = InferResponseType<(typeof api.routines)[":id"]["$get"], 200>;
type Body = InferRequestType<(typeof api.routines)[":id"]["$put"]>["json"];

type DraftTask = { kind: "task"; id: string; name: string; notes: string };
type DraftTemplate = { kind: "template"; id: string; templateId: string; name: string; exercises: string[] };
type DraftItem = DraftTask | DraftTemplate;

type Draft = {
  name: string;
  notes: string;
  items: DraftItem[];
  scheduled: boolean;
  days: number[];
  /** "07:00" */
  time: string;
};

/** Where routine pages live. */
export const ROUTINES_PATH = "/dashboard/routines";

function toDraft(r: RoutineDetail | undefined): Draft {
  if (!r) return { name: "", notes: "", items: [], scheduled: false, days: [0, 1, 2, 3, 4, 5, 6], time: "07:00" };
  return {
    name: r.name,
    notes: r.notes ?? "",
    scheduled: r.schedule !== null,
    days: r.schedule?.days ?? [0, 1, 2, 3, 4, 5, 6],
    time: r.schedule?.time ?? "07:00",
    items: r.items.map(
      (i): DraftItem =>
        i.kind === "task"
          ? { kind: "task", id: i.id, name: i.name, notes: i.notes ?? "" }
          : { kind: "template", id: i.id, templateId: i.templateId, name: i.template.name, exercises: i.template.exercises },
    ),
  };
}

/** Request body from the form, or the first problem found. */
function toBody(d: Draft): { body: Body } | { error: string } {
  if (!d.name.trim()) return { error: "Give the routine a name." };
  if (d.scheduled && d.days.length === 0) return { error: "Pick at least one day, or turn the schedule off." };
  if (d.scheduled && !d.time) return { error: "Pick a time for the schedule." };
  const items: NonNullable<Body["items"]> = [];
  for (const [i, e] of d.items.entries()) {
    if (e.kind === "template") {
      items.push({ kind: "template", id: e.id, templateId: e.templateId });
      continue;
    }
    if (!e.name.trim()) return { error: `Task ${i + 1}: give it a name.` };
    items.push({ kind: "task", id: e.id, name: e.name.trim(), notes: e.notes.trim() || null });
  }
  return {
    body: {
      name: d.name.trim(),
      notes: d.notes.trim() || null,
      items,
      schedule: d.scheduled ? { days: d.days, time: d.time } : null,
    },
  };
}

/** Create a routine (no `routine`) or edit one. */
export function RoutineEditor({ routine }: { routine?: RoutineDetail }) {
  return <EditorForm key={routine?.id ?? "new"} routine={routine} />;
}

function EditorForm({ routine }: { routine?: RoutineDetail }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const library = useTemplates();
  const [draft, setDraft] = useState(() => toDraft(routine));
  const [dirty, setDirty] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const update = (change: (d: Draft) => Draft) => {
    setDraft(change);
    setDirty(true);
    setProblem(undefined);
  };
  const updateTask = (id: string, change: (t: DraftTask) => DraftTask) =>
    update((d) => ({ ...d, items: d.items.map((e) => (e.id === id && e.kind === "task" ? change(e) : e)) }));
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: routinesKey, exact: true });
    void queryClient.invalidateQueries({ queryKey: scheduleKey });
  };

  const save = useMutation({
    mutationFn: async (body: Body) =>
      routine
        ? (await ok(api.routines[":id"].$put({ param: { id: routine.id }, json: body }))).json()
        : (await ok(api.routines.$post({ json: { ...body, id: crypto.randomUUID() } }))).json(),
    onSuccess: (saved) => {
      setDirty(false);
      queryClient.setQueryData(["routines", saved.id], saved);
      refresh();
      if (!routine) router.replace(`${ROUTINES_PATH}/${saved.id}`);
    },
  });

  const copy = useMutation({
    mutationFn: async () => (await ok(api.routines[":id"].copy.$post({ param: { id: routine!.id } }))).json(),
    onSuccess: (copied) => {
      queryClient.setQueryData(["routines", copied.id], copied);
      refresh();
      router.push(`${ROUTINES_PATH}/${copied.id}`);
    },
  });

  const remove = useMutation({
    mutationFn: () => ok(api.routines[":id"].$delete({ param: { id: routine!.id } })),
    onSuccess: () => {
      setDirty(false);
      queryClient.removeQueries({ queryKey: ["routines", routine!.id] });
      refresh();
      router.push(ROUTINES_PATH);
    },
  });

  function submit() {
    const result = toBody(draft);
    if ("error" in result) return setProblem(result.error);
    save.mutate(result.body);
  }

  function move(index: number, by: -1 | 1) {
    update((d) => {
      const items = [...d.items];
      [items[index], items[index + by]] = [items[index + by], items[index]];
      return { ...d, items };
    });
  }

  function addTemplate(templateId: string) {
    const t = library.data?.templates.find((x) => x.id === templateId);
    if (!t) return;
    update((d) => ({
      ...d,
      items: [...d.items, { kind: "template", id: crypto.randomUUID(), templateId: t.id, name: t.name, exercises: t.exercises }],
    }));
  }

  const folders = library.data?.folders ?? [];
  const templates = library.data?.templates ?? [];
  const loose = templates.filter((t) => !t.folderId || !folders.some((f) => f.id === t.folderId));

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="flex flex-col gap-3">
        <Field label="Name">
          <Input
            value={draft.name}
            maxLength={120}
            placeholder="Morning routine"
            autoFocus={!routine}
            onChange={(e) => update((d) => ({ ...d, name: e.target.value }))}
          />
        </Field>
        <Field label="Notes">
          <textarea
            value={draft.notes}
            maxLength={2000}
            rows={2}
            placeholder="Optional"
            onChange={(e) => update((d) => ({ ...d, notes: e.target.value }))}
            className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-base outline-none focus:border-accent"
          />
        </Field>
      </div>

      <ScheduleFields draft={draft} update={update} />

      {draft.items.length === 0 && (
        <p className="text-sm text-muted">Nothing in it yet. Add tasks, workout templates or both.</p>
      )}

      <ol className="flex flex-col gap-3">
        {draft.items.map((e, i) => (
          <li key={e.id}>
            {e.kind === "task" ? (
              <TaskCard
                task={e}
                first={i === 0}
                last={i === draft.items.length - 1}
                onChange={(change) => updateTask(e.id, change)}
                onMove={(by) => move(i, by)}
                onRemove={() => update((d) => ({ ...d, items: d.items.filter((x) => x.id !== e.id) }))}
              />
            ) : (
              <TemplateCard
                item={e}
                first={i === 0}
                last={i === draft.items.length - 1}
                onMove={(by) => move(i, by)}
                onRemove={() => update((d) => ({ ...d, items: d.items.filter((x) => x.id !== e.id) }))}
              />
            )}
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="secondary"
          onClick={() => update((d) => ({ ...d, items: [...d.items, { kind: "task", id: crypto.randomUUID(), name: "", notes: "" }] }))}
        >
          Add task
        </Button>
        {templates.length > 0 ? (
          <Select
            aria-label="Add a workout template"
            value=""
            onChange={(e) => addTemplate(e.target.value)}
            className="w-auto!"
          >
            <option value="">Add workout template…</option>
            {folders.map((f) => {
              const inside = templates.filter((t) => t.folderId === f.id);
              return inside.length === 0 ? null : (
                <optgroup key={f.id} label={f.name}>
                  {inside.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </optgroup>
              );
            })}
            {loose.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        ) : (
          library.isSuccess && (
            <Link href={`${TEMPLATES_PATH}/new`} className="text-sm font-medium text-accent">
              Make a workout template →
            </Link>
          )
        )}
      </div>

      <ErrorText>{problem ?? (save.isError && "Could not save the routine. Try again.")}</ErrorText>
      <div className="sticky bottom-(--tabbar-h) -mx-4 flex items-center gap-3 border-t border-line bg-background px-4 py-3 md:-mx-8 md:px-8">
        <Button type="submit" disabled={save.isPending || (!!routine && !dirty)}>
          {save.isPending ? "Saving…" : routine ? "Save changes" : "Create routine"}
        </Button>
        {routine && !dirty && save.isSuccess && <span className="text-sm text-muted">Saved</span>}
        {routine && (
          <span className="ml-auto flex flex-wrap justify-end gap-2">
            {!confirmingDelete && (
              <Button
                type="button"
                variant="secondary"
                disabled={dirty || copy.isPending}
                title={dirty ? "Save changes first" : "Make a copy, e.g. to schedule it at another time"}
                onClick={() => copy.mutate()}
              >
                Duplicate
              </Button>
            )}
            {confirmingDelete ? (
              <>
                <Button type="button" variant="danger" disabled={remove.isPending} onClick={() => remove.mutate()}>
                  Yes, delete
                </Button>
                <Button type="button" variant="secondary" onClick={() => setConfirmingDelete(false)}>
                  Keep
                </Button>
              </>
            ) : (
              <Button type="button" variant="danger" onClick={() => setConfirmingDelete(true)}>
                Delete routine
              </Button>
            )}
          </span>
        )}
      </div>
      <ErrorText>
        {remove.isError && "Could not delete the routine. Try again."}
        {copy.isError && "Could not duplicate the routine. Try again."}
      </ErrorText>
    </form>
  );
}

const small =
  "rounded-md px-2 py-1 text-sm text-muted hover:bg-raised hover:text-foreground disabled:opacity-30";

function TemplateCard({
  item,
  first,
  last,
  onMove,
  onRemove,
}: {
  item: DraftTemplate;
  first: boolean;
  last: boolean;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  return (
    <div className="flex items-start gap-2 rounded-xl border border-l-4 border-line border-l-accent p-4">
      <div className="min-w-0 flex-1">
        <span className="label text-accent!">Workout</span>
        <Link href={`${TEMPLATES_PATH}/${item.templateId}`} className="block font-medium hover:underline">
          {item.name}
        </Link>
        <span className="block truncate text-sm text-muted">
          {item.exercises.length === 0 ? "No exercises" : item.exercises.join(", ")}
        </span>
      </div>
      <div className="flex shrink-0">
        <button type="button" className={small} disabled={first} onClick={() => onMove(-1)} aria-label={`Move ${item.name} up`}>
          ↑
        </button>
        <button type="button" className={small} disabled={last} onClick={() => onMove(1)} aria-label={`Move ${item.name} down`}>
          ↓
        </button>
        <button type="button" className={small} onClick={onRemove} aria-label={`Remove ${item.name}`}>
          Remove
        </button>
      </div>
    </div>
  );
}

/** Days and a time, or off. */
function ScheduleFields({ draft, update }: { draft: Draft; update: (change: (d: Draft) => Draft) => void }) {
  return (
    <fieldset className="flex flex-col gap-3 rounded-xl border border-line p-4">
      <label className="flex items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          checked={draft.scheduled}
          onChange={(e) => update((d) => ({ ...d, scheduled: e.target.checked }))}
        />
        Schedule it
      </label>
      {draft.scheduled ? (
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex flex-col gap-1.5">
            <span className="text-sm text-muted">Days</span>
            <div className="flex gap-1">
              {DAY_LETTERS.map((letter, day) => {
                const on = draft.days.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={on}
                    aria-label={["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][day]}
                    onClick={() =>
                      update((d) => ({
                        ...d,
                        days: on ? d.days.filter((x) => x !== day) : [...d.days, day].sort(),
                      }))
                    }
                    className={`size-9 rounded-lg border text-sm font-medium ${
                      on ? "border-accent bg-accent text-on-accent" : "border-line bg-surface text-muted"
                    }`}
                  >
                    {letter}
                  </button>
                );
              })}
            </div>
          </div>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm text-muted">Time</span>
            <Input
              type="time"
              required
              value={draft.time}
              className="w-auto"
              onChange={(e) => update((d) => ({ ...d, time: e.target.value }))}
            />
          </label>
        </div>
      ) : (
        <p className="text-sm text-muted">Scheduled routines show on your timeline at their time. Duplicate one to do it at another time too.</p>
      )}
    </fieldset>
  );
}

function TaskCard({
  task,
  first,
  last,
  onChange,
  onMove,
  onRemove,
}: {
  task: DraftTask;
  first: boolean;
  last: boolean;
  onChange: (change: (t: DraftTask) => DraftTask) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const label = task.name.trim() || "task";
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line p-4">
      <div className="flex items-center gap-2">
        <span aria-hidden className="size-4 shrink-0 rounded border border-muted" />
        <Input
          aria-label="Task"
          value={task.name}
          maxLength={200}
          placeholder="Drink a glass of water"
          autoFocus={!task.name}
          className="flex-1"
          onChange={(e) => onChange((t) => ({ ...t, name: e.target.value }))}
        />
        <div className="flex shrink-0">
          <button type="button" className={small} disabled={first} onClick={() => onMove(-1)} aria-label={`Move ${label} up`}>
            ↑
          </button>
          <button type="button" className={small} disabled={last} onClick={() => onMove(1)} aria-label={`Move ${label} down`}>
            ↓
          </button>
          <button type="button" className={small} onClick={onRemove} aria-label={`Remove ${label}`}>
            Remove
          </button>
        </div>
      </div>
      <Input
        aria-label="Task notes"
        value={task.notes}
        maxLength={1000}
        placeholder="Notes (optional), e.g. 10 minutes"
        className="text-sm"
        onChange={(e) => onChange((t) => ({ ...t, notes: e.target.value }))}
      />
    </div>
  );
}
