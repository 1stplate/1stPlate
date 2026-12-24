"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { SeasonBar } from "@/components/program-parts";
import { Button, ErrorText, Field, Input, Select } from "@/components/ui";
import { formatDay } from "@/lib/goals";
import { useToday } from "@/lib/mood";
import { PROGRAMS_PATH, type ProgramSummary, TooSoon, type TrainingEvent, useEvents, useProgramMutations, usePrograms } from "@/lib/program-data";
import { countdown, fitToEvent, type StarterId, STARTERS, weekOn } from "@/lib/programs";

/** "Week 3 of 12", "Starts Jan 4, 2027", "Finished", "Not scheduled". */
export function programStatus(p: Pick<ProgramSummary, "startDay" | "weeks">, today: string) {
  if (!p.startDay) return "Not scheduled";
  const week = weekOn(p.startDay, today);
  if (week < 0) return `Starts ${formatDay(p.startDay)}`;
  return week >= p.weeks ? "Finished" : `Week ${week + 1} of ${p.weeks}`;
}

/** Programs page: events, your programs and the built-in ones. */
export function Programs() {
  const today = useToday();
  const programs = usePrograms();
  const events = useEvents();
  if (programs.isError || events.isError) return <ErrorText>Could not load your programs. Reload to try again.</ErrorText>;
  if (!today || !programs.data || !events.data) return <p className="text-sm text-muted">Loading…</p>;
  const isPast = (p: ProgramSummary) => p.startDay !== null && weekOn(p.startDay, today) >= p.weeks;
  const active = programs.data.filter((p) => !isPast(p));
  const past = programs.data.filter(isPast);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Programs</h1>
        <Link href={`${PROGRAMS_PATH}/new`} className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent hover:opacity-90">
          New program
        </Link>
      </div>

      {programs.data.length > 0 && (
        <section aria-label="Your programs" className="flex flex-col gap-3">
          {[...active, ...past].map((p) => (
            <Link key={p.id} href={`${PROGRAMS_PATH}/${p.id}`} className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 hover:bg-raised">
              <span className="flex items-start gap-3">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate font-semibold">{p.name}</span>
                  <span className="font-mono text-xs text-muted">
                    {programStatus(p, today)} · {p.done} of {p.sessions} done
                    {p.coach && ` · from ${p.coach}`}
                  </span>
                </span>
                {p.event && p.event.day >= today && <span className="shrink-0 text-sm font-medium text-accent">{countdown(today, p.event.day)}</span>}
              </span>
              <SeasonBar phases={p.phases} weeks={p.weeks} week={p.startDay ? weekOn(p.startDay, today) : null} />
            </Link>
          ))}
        </section>
      )}

      <Events events={events.data} today={today} />
      <Starters events={events.data.filter((e) => e.day > today)} today={today} />
    </div>
  );
}

function Events({ events, today }: { events: TrainingEvent[]; today: string }) {
  const [editing, setEditing] = useState<string | null>(null);
  const upcoming = events.filter((e) => e.day >= today);
  return (
    <section aria-label="Events" className="flex flex-col gap-3">
      <div className="flex min-h-9 items-center justify-between">
        <h2 className="text-base font-semibold">Events</h2>
        {editing !== "new" && (
          <button type="button" onClick={() => setEditing("new")} className="min-h-9 rounded-md px-3 text-sm font-semibold text-accent hover:bg-raised">
            Add event
          </button>
        )}
      </div>
      {editing === "new" && <EventForm today={today} onDone={() => setEditing(null)} />}
      {upcoming.length === 0 && editing !== "new" && <p className="text-sm text-muted">Add a race or meet to train for.</p>}
      {upcoming.length > 0 && (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {upcoming.map((e) => (
            <li key={e.id}>
              {editing === e.id ? (
                <div className="p-3">
                  <EventForm event={e} today={today} onDone={() => setEditing(null)} />
                </div>
              ) : (
                <button type="button" aria-label={`Edit ${e.name}`} onClick={() => setEditing(e.id)} className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-raised">
                  <Icon name="target" size={17} className="text-accent" />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-semibold">{e.name}</span>
                    <span className="font-mono text-xs text-muted">{formatDay(e.day)}</span>
                  </span>
                  <span className="text-sm font-medium">{countdown(today, e.day)}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function EventForm({ event, today, onDone }: { event?: TrainingEvent; today: string; onDone: () => void }) {
  const { addEvent, changeEvent, removeEvent } = useProgramMutations();
  const [name, setName] = useState(event?.name ?? "");
  const [day, setDay] = useState(event?.day ?? "");
  const busy = addEvent.isPending || changeEvent.isPending || removeEvent.isPending;
  return (
    <form
      className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4"
      onSubmit={(e) => {
        e.preventDefault();
        const body = { name: name.trim(), day };
        if (event) changeEvent.mutate({ id: event.id, ...body }, { onSuccess: onDone });
        else addEvent.mutate(body, { onSuccess: onDone });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Event">
          <Input required maxLength={120} value={name} placeholder="City marathon" autoFocus onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Date">
          <Input type="date" required min={today} value={day} onChange={(e) => setDay(e.target.value)} />
        </Field>
      </div>
      <ErrorText>{(addEvent.isError || changeEvent.isError || removeEvent.isError) && "Could not save. Try again."}</ErrorText>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy || !name.trim() || !day}>
          Save
        </Button>
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        {event && (
          <Button type="button" variant="danger" className="ml-auto" disabled={busy} onClick={() => removeEvent.mutate(event.id, { onSuccess: onDone })}>
            Delete
          </Button>
        )}
      </div>
    </form>
  );
}

function Starters({ events, today }: { events: TrainingEvent[]; today: string }) {
  const [open, setOpen] = useState<StarterId>();
  return (
    <section aria-label="Built-in programs" className="flex flex-col gap-3">
      <h2 className="text-base font-semibold">Built-in programs</h2>
      <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
        {STARTERS.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              aria-expanded={open === s.id}
              onClick={() => setOpen(open === s.id ? undefined : s.id)}
              className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-raised"
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm font-semibold">{s.name}</span>
                <span className="text-xs text-muted">{s.note}</span>
              </span>
              <span className="font-mono text-xs text-muted">
                {s.minWeeks} to {s.maxWeeks} weeks
              </span>
              <Icon name="chevron" size={16} className={`text-muted transition-transform ${open === s.id ? "rotate-90" : ""}`} />
            </button>
            {open === s.id && <StarterForm starter={s} events={events} today={today} />}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted">
        These are general programs. If you have an injury or a health condition, check with a doctor first. For one made for you, ask{" "}
        <Link href="/coach" className="font-medium text-accent">
          Coach
        </Link>
        .
      </p>
    </section>
  );
}

function StarterForm({ starter, events, today }: { starter: (typeof STARTERS)[number]; events: TrainingEvent[]; today: string }) {
  const router = useRouter();
  const { starter: create } = useProgramMutations();
  const [eventId, setEventId] = useState(() => events.find((e) => fitToEvent(starter.id, today, e.day))?.id ?? "");
  const event = events.find((e) => e.id === eventId);
  const fit = event ? fitToEvent(starter.id, today, event.day) : undefined;
  return (
    <div className="flex flex-col gap-3 border-t border-line px-4 py-3.5">
      <Field label="Train for">
        <Select value={eventId} onChange={(e) => setEventId(e.target.value)}>
          <option value="">No event, start next Monday</option>
          {events.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}, {formatDay(e.day)}
            </option>
          ))}
        </Select>
      </Field>
      <p className="text-sm text-muted">
        {fit === null
          ? `${event!.name} is too soon. This program needs at least ${starter.minWeeks} weeks.`
          : fit
            ? `${fit.weeks} weeks, starting ${formatDay(fit.startDay)}.`
            : `${starter.usualWeeks} weeks.`}
      </p>
      <ErrorText>{create.isError && (create.error instanceof TooSoon ? "That event is too soon for this program." : "Could not create it. Try again.")}</ErrorText>
      <Button
        type="button"
        className="self-start"
        disabled={fit === null || create.isPending}
        onClick={() => create.mutate({ starter: starter.id, eventId: eventId || undefined }, { onSuccess: (p) => router.push(`${PROGRAMS_PATH}/${p.id}`) })}
      >
        {create.isPending ? "Creating…" : "Use this program"}
      </Button>
    </div>
  );
}

