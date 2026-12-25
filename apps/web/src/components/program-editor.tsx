"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useFormDraft } from "@/lib/form-draft";
import { ExercisePicker } from "@/components/exercise-picker";
import { Icon } from "@/components/icons";
import { Button, ErrorText, Field, Input, Select, Textarea } from "@/components/ui";
import type { TrackingType } from "@/lib/records";
import { type ProgramBody, type ProgramDetail, PROGRAMS_PATH, useProgramMutations } from "@/lib/program-data";
import { MAX_WEEKS } from "@/lib/programs";
import { useTemplates } from "@/lib/templates";
import { distanceUnit, formatDistance, formatDuration, parseDuration, toMetres, type UnitSystem } from "@/lib/units";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** Numbers are held as typed. */
type DraftBlock = {
  key: string;
  exerciseId: string;
  name: string;
  trackingType: TrackingType;
  sets: string;
  reps: string;
  percent: string;
  distance: string;
  time: string;
  notes: string | null;
};
type DraftSession = {
  id: string;
  week: number;
  weekday: number;
  name: string;
  notes: string;
  kind: "exercises" | "template" | "note";
  templateId: string;
  blocks: DraftBlock[];
};
type Draft = { name: string; notes: string; weeks: string; phases: { key: string; name: string; weeks: string }[]; sessions: DraftSession[] };

function toDraft(p: ProgramDetail | undefined, unit: UnitSystem): Draft {
  if (!p) return { name: "", notes: "", weeks: "8", phases: [], sessions: [] };
  return {
    name: p.name,
    notes: p.notes ?? "",
    weeks: String(p.weeks),
    phases: p.phases.map((x) => ({ key: crypto.randomUUID(), name: x.name, weeks: String(x.weeks) })),
    sessions: p.sessions.map((s) => ({
      id: s.id,
      week: s.week,
      weekday: s.weekday,
      name: s.name,
      notes: s.notes ?? "",
      kind: s.templateId ? "template" : s.blocks.length > 0 ? "exercises" : "note",
      templateId: s.templateId ?? "",
      blocks: s.blocks.map((b) => ({
        key: crypto.randomUUID(),
        exerciseId: b.exerciseId,
        name: b.name,
        trackingType: b.trackingType,
        sets: String(b.sets),
        reps: b.reps ? String(b.reps) : "",
        percent: b.percent ? String(Math.round(b.percent * 100)) : "",
        distance: b.distanceM ? formatDistance(b.distanceM, unit) : "",
        time: b.durationS ? formatDuration(b.durationS) : "",
        notes: b.notes,
      })),
    })),
  };
}

const whole = (t: string, min: number, max: number) => {
  const n = Number(t);
  return t.trim() !== "" && Number.isInteger(n) && n >= min && n <= max ? n : undefined;
};

/** Request body from the form, or the first problem found. */
function toBody(d: Draft, unit: UnitSystem, program?: ProgramDetail): { body: ProgramBody } | { error: string } {
  if (!d.name.trim()) return { error: "Give the program a name." };
  const weeks = whole(d.weeks, 1, MAX_WEEKS);
  if (!weeks) return { error: `Enter 1 to ${MAX_WEEKS} weeks.` };
  const phases: { name: string; weeks: number }[] = [];
  for (const p of d.phases) {
    const n = whole(p.weeks, 1, MAX_WEEKS);
    if (!p.name.trim() || !n) return { error: "Give each phase a name and a number of weeks." };
    phases.push({ name: p.name.trim(), weeks: n });
  }
  const total = phases.reduce((n, p) => n + p.weeks, 0);
  if (phases.length > 0 && total !== weeks) return { error: `The phases add up to ${total} weeks, not ${weeks}.` };
  const sessions: NonNullable<ProgramBody["sessions"]> = [];
  for (const s of d.sessions) {
    const where = `Week ${s.week + 1}, ${WEEKDAYS[s.weekday]}`;
    if (s.week >= weeks) return { error: `${where} is past the end. Delete it or add weeks.` };
    if (!s.name.trim()) return { error: `${where}: give the session a name.` };
    if (s.kind === "template" && !s.templateId) return { error: `${where}: pick a template.` };
    const blocks = [];
    for (const b of s.kind === "exercises" ? s.blocks : []) {
      const bad = { error: `${where}: check the numbers for ${b.name}.` };
      const sets = b.sets.trim() ? whole(b.sets, 1, 20) : 1;
      const reps = b.reps.trim() ? whole(b.reps, 1, 1000) : null;
      const percent = b.percent.trim() ? whole(b.percent, 20, 110) : null;
      const distance = b.distance.trim() ? Number(b.distance) : null;
      const durationS = b.time.trim() ? parseDuration(b.time) : null;
      if (sets === undefined || reps === undefined || percent === undefined || durationS === undefined || durationS === 0) return bad;
      if (distance !== null && !(distance > 0 && distance < 1000)) return bad;
      blocks.push({
        exerciseId: b.exerciseId,
        sets,
        reps,
        percent: percent === null ? null : percent / 100,
        distanceM: distance === null ? null : toMetres(distance, unit),
        durationS,
        notes: b.notes,
      });
    }
    sessions.push({
      id: s.id,
      week: s.week,
      weekday: s.weekday,
      name: s.name.trim(),
      notes: s.notes.trim() || null,
      templateId: s.kind === "template" ? s.templateId : null,
      blocks,
    });
  }
  return {
    body: { name: d.name.trim(), notes: d.notes.trim() || null, weeks, phases, sessions, startDay: program?.startDay ?? null, eventId: program?.eventId ?? null },
  };
}

type Assigned = { save: (body: ProgramBody, onSuccess: () => void) => void; pending: boolean; failed: boolean };

/** Build a program week by week, or change one. `assigned` saves a client's program instead of your own. */
export function ProgramEditor({ program, unit: currentUnit, onDone, assigned }: { program?: ProgramDetail; unit: UnitSystem; onDone?: () => void; assigned?: Assigned }) {
  const router = useRouter();
  const { save } = useProgramMutations();
  const { draft, setDraft, setDirty, unit } = useFormDraft((u) => toDraft(program, u), program, currentUnit);
  const [startDay, setStartDay] = useState(program?.startDay ?? "");
  // A client's program holds copies in their templates, which aren't in this account's list.
  const theirs = assigned
    ? [...new Map(program?.sessions.flatMap((s) => (s.templateId && s.templateName ? [[s.templateId, s.templateName] as const] : []))).entries()].map(([id, name]) => ({ id, name }))
    : [];
  const [week, setWeek] = useState(0);
  const [open, setOpen] = useState<string>();
  const [problem, setProblem] = useState<string>();

  const update = (change: (d: Draft) => Draft) => {
    setDraft(change);
    setDirty(true);
    setProblem(undefined);
  };
  const updateSession = (id: string, change: Partial<DraftSession>) =>
    update((d) => ({ ...d, sessions: d.sessions.map((s) => (s.id === id ? { ...s, ...change } : s)) }));

  const weeks = whole(draft.weeks, 1, MAX_WEEKS) ?? 1;
  const shownWeek = Math.min(week, weeks - 1);
  const here = draft.sessions.filter((s) => s.week === shownWeek).sort((a, b) => a.weekday - b.weekday);
  const next = draft.sessions.some((s) => s.week === shownWeek + 1);

  function addSession() {
    const id = crypto.randomUUID();
    const used = new Set(here.map((s) => s.weekday));
    const weekday = [0, 1, 2, 3, 4, 5, 6].find((d) => !used.has(d)) ?? 0;
    update((d) => ({ ...d, sessions: [...d.sessions, { id, week: shownWeek, weekday, name: "", notes: "", kind: "exercises", templateId: "", blocks: [] }] }));
    setOpen(id);
  }

  /** Copies this week over the next one, then goes there. */
  function copyOn() {
    update((d) => ({
      ...d,
      sessions: [
        ...d.sessions,
        ...here.map((s) => ({ ...s, id: crypto.randomUUID(), week: shownWeek + 1, blocks: s.blocks.map((b) => ({ ...b, key: crypto.randomUUID() })) })),
      ],
    }));
    setWeek(shownWeek + 1);
    setOpen(undefined);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const result = toBody(draft, unit, program);
    if ("error" in result) return setProblem(result.error);
    if (assigned)
      return assigned.save({ ...result.body, startDay: startDay || null }, () => {
        setDirty(false);
        onDone?.();
      });
    save.mutate(
      { id: program?.id, body: result.body },
      {
        onSuccess: (saved) => {
          setDirty(false);
          if (onDone) return onDone();
          // The page stays mounted in the background, so clear the form for the next new program.
          setDraft(toDraft(undefined, unit));
          setWeek(0);
          setOpen(undefined);
          router.push(`${PROGRAMS_PATH}/${saved.id}`);
        },
      },
    );
  }

  const step = "flex size-9 items-center justify-center rounded-md text-muted hover:bg-raised hover:text-foreground disabled:opacity-30";
  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">{program ? "Edit program" : "New program"}</h1>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
        <Field label="Name">
          <Input value={draft.name} maxLength={120} placeholder="Spring block" onChange={(e) => update((d) => ({ ...d, name: e.target.value }))} />
        </Field>
        <Field label="Weeks">
          <Input inputMode="numeric" value={draft.weeks} onChange={(e) => update((d) => ({ ...d, weeks: e.target.value }))} />
        </Field>
      </div>
      {assigned && (
        <Field label="Week 1 starts">
          <Input
            type="date"
            value={startDay}
            onChange={(e) => {
              setStartDay(e.target.value);
              setDirty(true);
            }}
          />
        </Field>
      )}
      <Field label="Notes">
        <Textarea rows={2} maxLength={2000} placeholder="Optional" value={draft.notes} onChange={(e) => update((d) => ({ ...d, notes: e.target.value }))} />
      </Field>

      <section aria-label="Phases" className="flex flex-col gap-3">
        <div className="flex min-h-9 items-center justify-between">
          <h2 className="text-base font-semibold">Phases</h2>
          <button
            type="button"
            className="min-h-9 rounded-md px-3 text-sm font-semibold text-accent hover:bg-raised"
            onClick={() => update((d) => ({ ...d, phases: [...d.phases, { key: crypto.randomUUID(), name: "", weeks: "" }] }))}
          >
            Add phase
          </button>
        </div>
        {draft.phases.length === 0 && <p className="text-sm text-muted">Optional. Such as Base, Build and Taper.</p>}
        {draft.phases.map((p, i) => {
          const change = (c: Partial<typeof p>) => update((d) => ({ ...d, phases: d.phases.map((x) => (x.key === p.key ? { ...x, ...c } : x)) }));
          return (
            <div key={p.key} className="flex items-center gap-2">
              <Input aria-label={`Phase ${i + 1} name`} placeholder="Base" maxLength={40} value={p.name} onChange={(e) => change({ name: e.target.value })} />
              <Input aria-label={`Phase ${i + 1} weeks`} placeholder="Weeks" inputMode="numeric" className="max-w-24" value={p.weeks} onChange={(e) => change({ weeks: e.target.value })} />
              <button type="button" aria-label={`Remove phase ${i + 1}`} className={step} onClick={() => update((d) => ({ ...d, phases: d.phases.filter((x) => x.key !== p.key) }))}>
                ×
              </button>
            </div>
          );
        })}
      </section>

      <section aria-label="Sessions" className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <h2 className="flex-1 text-base font-semibold">
            Week {shownWeek + 1} of {weeks}
          </h2>
          <button type="button" className={step} aria-label="Previous week" disabled={shownWeek === 0} onClick={() => setWeek(shownWeek - 1)}>
            <Icon name="chevron" size={16} className="rotate-180" />
          </button>
          <button type="button" className={step} aria-label="Next week" disabled={shownWeek === weeks - 1} onClick={() => setWeek(shownWeek + 1)}>
            <Icon name="chevron" size={16} />
          </button>
        </div>
        {here.length === 0 && <p className="text-sm text-muted">No sessions this week.</p>}
        <ul className="flex flex-col gap-3">
          {here.map((s) => (
            <li key={s.id} className="rounded-xl border border-line bg-surface">
              <button type="button" aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? undefined : s.id)} className="flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left">
                <Icon name="chevron" size={16} className={`text-muted transition-transform ${open === s.id ? "rotate-90" : ""}`} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-semibold">{s.name || "New session"}</span>
                  <span className="text-xs text-muted">{WEEKDAYS[s.weekday]}</span>
                </span>
              </button>
              {open === s.id && (
                <SessionFields
                  session={s}
                  theirs={theirs}
                  unit={unit}
                  onChange={(c) => updateSession(s.id, c)}
                  onRemove={() => update((d) => ({ ...d, sessions: d.sessions.filter((x) => x.id !== s.id) }))}
                />
              )}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={addSession}>
            Add session
          </Button>
          {here.length > 0 && shownWeek < weeks - 1 && !next && (
            <Button type="button" variant="secondary" onClick={copyOn}>
              Copy to week {shownWeek + 2}
            </Button>
          )}
        </div>
      </section>

      <ErrorText>{problem ?? ((save.isError || assigned?.failed) && "Could not save. Try again.")}</ErrorText>
      <div className="flex gap-2">
        <Button type="submit" disabled={save.isPending || assigned?.pending}>
          {save.isPending || assigned?.pending ? "Saving…" : "Save program"}
        </Button>
        <Button type="button" variant="secondary" onClick={() => (onDone ? onDone() : router.push(PROGRAMS_PATH))}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function SessionFields({ session: s, theirs, unit, onChange, onRemove }: { session: DraftSession; theirs: { id: string; name: string }[]; unit: UnitSystem; onChange: (c: Partial<DraftSession>) => void; onRemove: () => void }) {
  const templates = [...theirs, ...(useTemplates().data?.templates ?? [])];
  const [picking, setPicking] = useState(false);
  const setBlock = (key: string, c: Partial<DraftBlock>) => onChange({ blocks: s.blocks.map((b) => (b.key === key ? { ...b, ...c } : b)) });
  return (
    <div className="flex flex-col gap-4 border-t border-line p-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Session name">
          <Input value={s.name} maxLength={120} placeholder="Long run" autoFocus={!s.name} onChange={(e) => onChange({ name: e.target.value })} />
        </Field>
        <Field label="Day">
          <Select value={s.weekday} onChange={(e) => onChange({ weekday: Number(e.target.value) })}>
            {WEEKDAYS.map((d, i) => (
              <option key={d} value={i}>
                {d}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="What to do">
          <Select value={s.kind} onChange={(e) => onChange({ kind: e.target.value as DraftSession["kind"] })}>
            <option value="exercises">Exercises</option>
            <option value="template">A template</option>
            <option value="note">Just a note</option>
          </Select>
        </Field>
      </div>

      {s.kind === "template" && (
        <Field label="Template">
          <Select
            value={s.templateId}
            onChange={(e) => {
              const t = templates.find((x) => x.id === e.target.value);
              onChange({ templateId: e.target.value, ...(!s.name && t && { name: t.name }) });
            }}
          >
            <option value="">Choose…</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </Field>
      )}

      {s.kind === "exercises" && (
        <div className="flex flex-col gap-3">
          {s.blocks.map((b) => (
            <BlockFields key={b.key} block={b} unit={unit} onChange={(c) => setBlock(b.key, c)} onRemove={() => onChange({ blocks: s.blocks.filter((x) => x.key !== b.key) })} />
          ))}
          {picking ? (
            <ExercisePicker
              onPick={(x) =>
                onChange({
                  blocks: [
                    ...s.blocks,
                    {
                      key: crypto.randomUUID(),
                      exerciseId: x.id,
                      name: x.name,
                      trackingType: x.trackingType,
                      sets: x.trackingType === "distance_duration" ? "1" : "3",
                      reps: "",
                      percent: "",
                      distance: "",
                      time: "",
                      notes: null,
                    },
                  ],
                })
              }
              onDone={() => setPicking(false)}
            />
          ) : (
            <Button type="button" variant="secondary" className="self-start" onClick={() => setPicking(true)}>
              Add exercise
            </Button>
          )}
        </div>
      )}

      <Field label="Session notes">
        <Textarea rows={2} maxLength={1000} placeholder="Optional" value={s.notes} onChange={(e) => onChange({ notes: e.target.value })} />
      </Field>
      <Button type="button" variant="danger" className="self-start" onClick={onRemove}>
        Delete session
      </Button>
    </div>
  );
}

function BlockFields({ block: b, unit, onChange, onRemove }: { block: DraftBlock; unit: UnitSystem; onChange: (c: Partial<DraftBlock>) => void; onRemove: () => void }) {
  const lifts = b.trackingType === "weight_reps" || b.trackingType === "bodyweight_reps";
  const field = (label: string, key: "sets" | "reps" | "percent" | "distance" | "time", placeholder?: string) => (
    <Field label={label}>
      <Input inputMode={key === "time" ? "text" : "decimal"} placeholder={placeholder} value={b[key]} onChange={(e) => onChange({ [key]: e.target.value })} />
    </Field>
  );
  return (
    <fieldset className="flex flex-col gap-2 rounded-lg border border-line p-3">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{b.name}</span>
        <button type="button" aria-label={`Remove ${b.name}`} onClick={onRemove} className="flex size-8 items-center justify-center text-muted hover:text-danger">
          ×
        </button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {field("Sets", "sets")}
        {lifts && field("Reps", "reps", "5")}
        {b.trackingType === "weight_reps" && field("% of max", "percent", "75")}
        {b.trackingType === "distance_duration" && field(unit === "imperial" ? "Miles" : `Distance (${distanceUnit(unit)})`, "distance", "8")}
        {!lifts && field("Time", "time", "30m")}
      </div>
    </fieldset>
  );
}
