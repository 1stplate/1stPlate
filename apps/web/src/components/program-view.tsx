"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { ProgramEditor } from "@/components/program-editor";
import { SeasonBar, SessionRow } from "@/components/program-parts";
import { programStatus } from "@/components/programs";
import { Button, ErrorText, Field, Input, Select } from "@/components/ui";
import { formatDay } from "@/lib/goals";
import { useToday } from "@/lib/mood";
import { useProfile } from "@/lib/profile";
import { type ProgramDetail, PROGRAMS_PATH, useEvents, useProgram, useProgramMutations } from "@/lib/program-data";
import { countdown, mondayOf, phaseOf, sessionDay, startForEvent, weekOn } from "@/lib/programs";
import { addDays, dayLabel } from "@/lib/schedule";
import type { UnitSystem } from "@/lib/units";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function ProgramPage({ id }: { id: string }) {
  const program = useProgram(id);
  const unit = useProfile().data?.unitSystem;
  const today = useToday();
  const [editing, setEditing] = useState(false);
  if (program.isError) return <ErrorText>Could not load this program. Reload to try again.</ErrorText>;
  if (program.data === null) return <p className="text-sm text-muted">This program doesn&apos;t exist.</p>;
  if (!program.data || !unit || !today) return <p className="text-sm text-muted">Loading…</p>;
  return (
    <div className="flex flex-col gap-6">
      <Link href={PROGRAMS_PATH} className="text-sm text-muted hover:text-foreground">
        ← Programs
      </Link>
      {editing ? (
        <ProgramEditor program={program.data} unit={unit} onDone={() => setEditing(false)} />
      ) : (
        <View program={program.data} unit={unit} today={today} onEdit={() => setEditing(true)} />
      )}
    </div>
  );
}

function View({ program: p, unit, today, onEdit }: { program: ProgramDetail; unit: UnitSystem; today: string; onEdit: () => void }) {
  const current = p.startDay ? weekOn(p.startDay, today) : null;
  const [week, setWeek] = useState(Math.min(p.weeks - 1, Math.max(0, current ?? 0)));
  const [dating, setDating] = useState(false);
  const { patch } = useProgramMutations();
  const phase = phaseOf(p.phases, week);
  const sessions = p.sessions.filter((s) => s.week === week);
  const done = p.sessions.filter((s) => s.done).length;
  const lastWeek = p.startDay && addDays(p.startDay, (p.weeks - 1) * 7);
  const offEvent = p.event && lastWeek && mondayOf(p.event.day) !== lastWeek;
  const step = "flex size-9 items-center justify-center rounded-md text-muted hover:bg-raised hover:text-foreground disabled:opacity-30";

  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">{p.name}</h1>
          <p className="font-mono text-xs text-muted">
            {programStatus(p, today)} · {done} of {p.sessions.length} done
            {p.coach && ` · from ${p.coach}`}
          </p>
        </div>
        <Button type="button" variant="secondary" onClick={onEdit}>
          Edit
        </Button>
      </header>
      {p.notes && <p className="text-sm whitespace-pre-line text-muted">{p.notes}</p>}

      <section aria-label="Season" className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4 md:p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-0.5">
            {p.event ? (
              <>
                <span className="text-2xl font-semibold tracking-tight">{countdown(today, p.event.day)}</span>
                <span className="text-sm text-muted">
                  {p.event.name}, {formatDay(p.event.day)}
                </span>
              </>
            ) : p.startDay ? (
              <span className="text-sm text-muted">
                {formatDay(p.startDay)} to {formatDay(addDays(p.startDay, p.weeks * 7 - 1))}
              </span>
            ) : (
              <span className="text-sm text-muted">Set a start date to put this on your calendar.</span>
            )}
          </div>
          <button type="button" aria-expanded={dating} onClick={() => setDating(!dating)} className="-my-1 min-h-9 shrink-0 rounded-md px-3 text-sm font-semibold text-accent hover:bg-raised">
            Dates
          </button>
        </div>
        {dating && <Dates program={p} onDone={() => setDating(false)} />}
        {offEvent && !dating && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-muted">{p.event!.name} isn&apos;t in the last week.</p>
            <Button type="button" variant="secondary" disabled={patch.isPending} onClick={() => patch.mutate({ id: p.id, startDay: startForEvent(p.weeks, p.event!.day) })}>
              Line it up
            </Button>
            <ErrorText>{patch.isError && "Could not move it. Try again."}</ErrorText>
          </div>
        )}
        <SeasonBar phases={p.phases} weeks={p.weeks} week={current} />
      </section>

      <section aria-label="Week" className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-4 md:p-5">
        <div className="flex items-center gap-2">
          <div className="flex min-w-0 flex-1 flex-col">
            <h2 className="text-base font-semibold">
              Week {week + 1}
              {phase && <span className="font-normal text-muted"> · {phase.name}</span>}
            </h2>
            <span className="font-mono text-xs text-muted">
              {p.startDay ? `${formatDay(addDays(p.startDay, week * 7))}${week === current ? " · this week" : ""}` : `of ${p.weeks}`}
            </span>
          </div>
          <button type="button" className={step} aria-label="Previous week" disabled={week === 0} onClick={() => setWeek(week - 1)}>
            <Icon name="chevron" size={16} className="rotate-180" />
          </button>
          <button type="button" className={step} aria-label="Next week" disabled={week === p.weeks - 1} onClick={() => setWeek(week + 1)}>
            <Icon name="chevron" size={16} />
          </button>
        </div>
        {sessions.length === 0 ? (
          <p className="py-2 text-sm text-muted">Nothing this week.</p>
        ) : (
          <ul className="divide-y divide-line">
            {sessions.map((s) => {
              const day = p.startDay && sessionDay(p.startDay, s);
              return (
                <li key={s.id}>
                  <SessionRow session={s} unit={unit} when={day ? dayLabel(day, today) : WEEKDAYS[s.weekday]} emphasis={day === today} />
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <DeleteProgram id={p.id} />
    </>
  );
}

/** When the program runs: tied to an event, or from a start date. */
function Dates({ program: p, onDone }: { program: ProgramDetail; onDone: () => void }) {
  const events = useEvents();
  const { patch } = useProgramMutations();
  const [eventId, setEventId] = useState(p.event?.id ?? "");
  const [startDay, setStartDay] = useState(p.startDay ?? "");
  const event = events.data?.find((e) => e.id === eventId);
  return (
    <form
      className="flex flex-col gap-3 border-t border-line pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        patch.mutate({ id: p.id, eventId: eventId || null, startDay: startDay || null }, { onSuccess: onDone });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Event">
          <Select
            value={eventId}
            onChange={(e) => {
              setEventId(e.target.value);
              const picked = events.data?.find((x) => x.id === e.target.value);
              if (picked) setStartDay(startForEvent(p.weeks, picked.day));
            }}
          >
            <option value="">None</option>
            {events.data?.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}, {formatDay(e.day)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Week 1 starts">
          <Input type="date" value={startDay} onChange={(e) => setStartDay(e.target.value)} />
        </Field>
      </div>
      <p className="text-xs text-muted">{event ? "The last week lines up with the event." : "Weeks start on Monday. Leave empty to take it off your calendar."}</p>
      <ErrorText>{patch.isError && "Could not save. Try again."}</ErrorText>
      <div className="flex gap-2">
        <Button type="submit" disabled={patch.isPending}>
          Save
        </Button>
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function DeleteProgram({ id }: { id: string }) {
  const router = useRouter();
  const { remove } = useProgramMutations();
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <Button type="button" variant="danger" className="self-start" onClick={() => setAsking(true)}>
        Delete program
      </Button>
    );
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="text-sm">Delete this program? Workouts you did are kept.</p>
      <Button type="button" variant="danger" disabled={remove.isPending} onClick={() => remove.mutate(id, { onSuccess: () => router.push(PROGRAMS_PATH) })}>
        Delete
      </Button>
      <Button type="button" variant="secondary" onClick={() => setAsking(false)}>
        Keep
      </Button>
      <ErrorText>{remove.isError && "Could not delete. Try again."}</ErrorText>
    </div>
  );
}
