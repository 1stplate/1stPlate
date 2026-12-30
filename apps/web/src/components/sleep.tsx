"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { ScoreParts, ScoreRing } from "@/components/score";
import { TrendBars, trendChange } from "@/components/trend-bars";
import { Button, ErrorText, Field, Input, Select, Textarea } from "@/components/ui";
import { useToday } from "@/lib/mood";
import { useProfile } from "@/lib/profile";
import { addDays, dayLabel, zonedInstant } from "@/lib/schedule";
import { formatHours, SLEEP_PARTS, SLEEP_QUALITY, sleepLabel, type SleepPart } from "@/lib/sleep";
import { type Night, useNightOn, useNights, useNightsIn, useSleepMutations } from "@/lib/sleep-data";
import { spanDays, type TrendSettings, trendSpan } from "@/lib/trend";
import { parseDuration } from "@/lib/units";

const DAYS = 14;

const clock = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
const shownClock = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat(undefined, { timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(iso));

/** One part of a night in words, e.g. "7h 20m" or "35 min late". */
function partDetail(night: Night, part: SleepPart) {
  switch (part) {
    case "duration":
      return formatHours(night.asleepS);
    case "timing": {
      const m = night.bedtimeShiftMin!;
      return Math.abs(m) < 10 ? "On time" : `${formatHours(Math.abs(m) * 60)} ${m > 0 ? "later" : "earlier"} than usual`;
    }
    case "efficiency":
      return `${Math.round((night.asleepS / night.inBedS) * 100)}%`;
    case "quality":
      return SLEEP_QUALITY.find((q) => q.value === night.quality)?.label;
    case "stages":
      return formatHours(night.deepS! + night.remS!);
  }
}

/** Sleep page: a night's score, the last two weeks, and a form to log or change a night. */
export function Sleep() {
  const today = useToday();
  const timeZone = useProfile().data?.timezone;
  const nights = useNights(DAYS);
  const [picked, setPicked] = useState<string>();
  const [editing, setEditing] = useState(false);

  if (nights.isError) return <ErrorText>Could not load your sleep. Reload to try again.</ErrorText>;
  if (!today || !timeZone || !nights.data) return <p className="text-sm text-muted">Loading…</p>;
  const day = picked ?? today;
  const night = nights.data.find((n) => n.day === day);
  const scored = nights.data;
  const mean = (f: (n: Night) => number) => scored.reduce((a, n) => a + f(n), 0) / scored.length;

  return (
    <>
      <section aria-label="Night" className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4 md:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <h2 className="text-base font-semibold">{day === today ? "Last night" : dayLabel(day, today)}</h2>
            {night && (
              <p className="font-mono text-xs text-muted">
                {shownClock(night.bedAt, timeZone)} to {shownClock(night.wakeAt, timeZone)}
              </p>
            )}
          </div>
          {night && !editing && (
            <button type="button" onClick={() => setEditing(true)} className="-my-1 min-h-9 rounded-md px-3 text-sm font-semibold text-accent hover:bg-raised">
              Edit
            </button>
          )}
        </div>
        {night && !editing ? (
          <>
            <div className="flex flex-col items-center gap-5 sm:flex-row">
              <ScoreRing score={night.score} label={sleepLabel(night.score)} size={132} />
              <ScoreParts
                parts={night.parts.map((p) => ({ key: p.part, label: SLEEP_PARTS[p.part].label, score: p.score, detail: partDetail(night, p.part) }))}
              />
            </div>
            {night.note && <p className="text-sm text-muted">{night.note}</p>}
          </>
        ) : (
          <NightForm key={day} day={day} today={today} timeZone={timeZone} night={night} onDone={() => setEditing(false)} />
        )}
      </section>

      <section aria-label="Last two weeks" className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 md:p-5">
        <h2 className="text-base font-semibold">Last 14 nights</h2>
        <div className="flex h-28 items-end gap-1" role="group" aria-label={`${scored.length} nights logged`}>
          {Array.from({ length: DAYS }, (_, i) => addDays(today, i - DAYS + 1)).map((d) => {
            const n = nights.data.find((x) => x.day === d);
            const on = d === day;
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                aria-label={`${dayLabel(d, today)}: ${n ? `${n.score}, ${formatHours(n.asleepS)}` : "not logged"}`}
                onClick={() => {
                  setPicked(d);
                  setEditing(false);
                }}
                className={`flex h-full flex-1 items-end rounded-sm ${on ? "bg-raised ring-1 ring-accent" : "hover:bg-raised"}`}
              >
                <span
                  className={`w-full rounded-sm ${n ? "bg-accent" : "bg-line"} ${n && !on ? "opacity-60" : ""}`}
                  style={{ height: n ? `${Math.max(6, n.score)}%` : 2 }}
                />
              </button>
            );
          })}
        </div>
        <p className="font-mono text-xs text-muted">
          {scored.length === 0
            ? "Nothing logged yet"
            : `Average ${Math.round(mean((n) => n.score))} · ${formatHours(mean((n) => n.asleepS))} a night`}
        </p>
      </section>
      <p className="text-xs text-muted">
        The score uses what you log: time asleep against the hours recommended for your age, how regular your bedtime is, time awake, how it felt, and
        deep and REM sleep. It isn&apos;t medical advice.
      </p>
    </>
  );
}

function NightForm({
  day,
  today,
  timeZone,
  night,
  onDone,
}: {
  day: string;
  today: string;
  timeZone: string;
  night?: Night;
  onDone: () => void;
}) {
  const { save, remove } = useSleepMutations();
  const time = (s: number | null | undefined) => (s == null ? "" : formatHours(s));
  const [bed, setBed] = useState(night ? clock(night.bedAt, timeZone) : "22:30");
  const [wake, setWake] = useState(night ? clock(night.wakeAt, timeZone) : "06:30");
  const [awake, setAwake] = useState(time(night?.awakeS));
  const [quality, setQuality] = useState(night?.quality ? String(night.quality) : "");
  const [deep, setDeep] = useState(time(night?.deepS));
  const [rem, setRem] = useState(time(night?.remS));
  const [note, setNote] = useState(night?.note ?? "");
  const [problem, setProblem] = useState<string>();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!bed || !wake) return setProblem("Enter both times.");
    // Plain numbers are minutes here: nobody was awake for 30 seconds.
    const read = (t: string) => (t.trim() === "" ? null : /^\d+$/.test(t.trim()) ? Number(t) * 60 : parseDuration(t));
    const [awakeS, deepS, remS] = [read(awake), read(deep), read(rem)];
    if (awakeS === undefined || deepS === undefined || remS === undefined) return setProblem('Enter times like "1h 20m" or minutes.');
    const wakeAt = zonedInstant(day, wake, timeZone);
    // A bedtime later than the wake time was the evening before.
    const bedAt = zonedInstant(bed >= wake ? addDays(day, -1) : day, bed, timeZone);
    if (wakeAt.getTime() > Date.now()) return setProblem("That wake time is still to come.");
    if ((awakeS ?? 0) + (deepS ?? 0) + (remS ?? 0) >= (wakeAt.getTime() - bedAt.getTime()) / 1000) return setProblem("Those add up to more than the night.");
    setProblem(undefined);
    save.mutate(
      {
        day,
        night: {
          bedAt: bedAt.toISOString(),
          wakeAt: wakeAt.toISOString(),
          awakeS,
          deepS,
          remS,
          quality: quality ? Number(quality) : null,
          note: note.trim() || null,
        },
      },
      { onSuccess: onDone, onError: () => setProblem("Could not save. Try again.") },
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Went to bed">
          <Input type="time" required value={bed} onChange={(e) => setBed(e.target.value)} />
        </Field>
        <Field label="Got up">
          <Input type="time" required value={wake} onChange={(e) => setWake(e.target.value)} />
        </Field>
        <Field label="Time awake">
          <Input value={awake} placeholder="20m" onChange={(e) => setAwake(e.target.value)} />
        </Field>
        <Field label="How it felt">
          <Select value={quality} onChange={(e) => setQuality(e.target.value)}>
            <option value="">Not set</option>
            {SLEEP_QUALITY.map((q) => (
              <option key={q.value} value={q.value}>
                {q.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <details className="text-sm" open={night?.deepS != null || Boolean(night?.note) || undefined}>
        <summary className="cursor-pointer py-1 font-medium text-accent">Sleep stages and note</summary>
        <div className="mt-2 grid grid-cols-2 gap-3">
          <Field label="Deep">
            <Input value={deep} placeholder="1h 20m" onChange={(e) => setDeep(e.target.value)} />
          </Field>
          <Field label="REM">
            <Input value={rem} placeholder="1h 45m" onChange={(e) => setRem(e.target.value)} />
          </Field>
          <div className="col-span-2">
            <Field label="Note">
              <Textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </div>
        </div>
      </details>
      <ErrorText>{problem ?? (remove.isError && "Could not delete. Try again.")}</ErrorText>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? "Saving…" : night ? "Save" : day === today ? "Log last night" : "Log this night"}
        </Button>
        {night && (
          <>
            <Button type="button" variant="secondary" onClick={onDone}>
              Cancel
            </Button>
            <Button type="button" variant="danger" className="ml-auto" disabled={remove.isPending} onClick={() => remove.mutate(day, { onSuccess: onDone })}>
              Delete
            </Button>
          </>
        )}
      </div>
    </form>
  );
}

/** Dashboard tile: last night's sleep. */
export function SleepTile() {
  const today = useToday();
  const nights = useNights(DAYS);
  const night = nights.data?.find((n) => n.day === today);
  return (
    <Link href="/readiness/sleep" className="flex flex-col gap-3.5 rounded-xl border border-line bg-surface p-4 hover:bg-raised md:p-4.5">
      <span className="flex items-center gap-2 text-muted">
        <Icon name="moon" size={15} />
        <span className="label">Sleep</span>
      </span>
      {nights.isError ? (
        <span className="text-sm text-danger">Could not load sleep.</span>
      ) : !nights.data ? (
        <span className="text-sm text-muted">Loading…</span>
      ) : night ? (
        <>
          <span className="flex items-baseline gap-2">
            <span className="font-mono text-3xl font-medium tracking-tight">{night.score}</span>
            <span className="text-sm text-muted">{sleepLabel(night.score)}</span>
          </span>
          <span className="font-mono text-xs text-muted">{formatHours(night.asleepS)} asleep</span>
        </>
      ) : (
        <span className="flex flex-1 flex-col justify-end gap-1">
          <span className="text-sm font-medium">Last night isn&apos;t logged</span>
          <span className="text-xs text-accent">Log it →</span>
        </span>
      )}
    </Link>
  );
}

/** Readiness page: one night, as its trend once logged, else the form. */
export function SleepCheckIn({ day, today, trend, onPick }: { day: string; today: string; trend: TrendSettings; onPick: (day: string) => void }) {
  const timeZone = useProfile().data?.timezone;
  const saved = useNightOn(day);
  // Null until the person switches: then the trend shows once the night is logged.
  const [view, setView] = useState<"log" | "trend" | null>(null);
  if (saved.isPending || !timeZone) return <div className="h-44 rounded-xl border border-line bg-surface" />;
  const night = saved.data ?? null;
  const shown = view ?? (night ? "trend" : "log");
  return (
    <section aria-label="Sleep" className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
      <div className="flex items-center gap-2">
        <h3 className={`flex-1 ${shown === "log" ? "label" : "text-sm font-semibold"}`}>
          Sleep
          {shown === "trend" && night && (
            <span className="font-normal text-muted">
              {" "}
              · {dayLabel(day, today)}: {night.score} {sleepLabel(night.score)}, {formatHours(night.asleepS)}
            </span>
          )}
        </h3>
        <button
          type="button"
          onClick={() => setView(shown === "log" ? "trend" : "log")}
          className="-my-1 flex min-h-8 items-center rounded-md px-2 text-xs font-semibold text-accent hover:bg-raised"
        >
          {shown === "log" ? "Trend" : night ? "Change" : "Log"}
        </button>
      </div>
      {shown === "trend" ? (
        <SleepTrend today={today} selected={day} trend={trend} onPick={onPick} />
      ) : (
        <NightForm day={day} today={today} timeZone={timeZone} night={night ?? undefined} onDone={() => setView(null)} />
      )}
      <ErrorText>{saved.isError && "Could not load this night."}</ErrorText>
    </section>
  );
}

/** Sleep scores over the chosen dates. */
function SleepTrend({ today, selected, trend, onPick }: { today: string; selected: string; trend: TrendSettings; onPick: (day: string) => void }) {
  const span = trendSpan(trend, today);
  const nights = useNightsIn(span);
  const shown = (nights.data ?? []).filter((n) => n.day >= span.from && n.day <= span.to);
  const values = shown.map((n) => ({ day: n.day, value: n.score, note: n.note }));
  const mean = (f: (n: Night) => number) => shown.reduce((a, n) => a + f(n), 0) / shown.length;
  const signed = (v: number) => `${Math.round(v) < 0 ? "−" : Math.round(v) > 0 ? "+" : ""}${Math.abs(Math.round(v))}`;
  return (
    <>
      <TrendBars
        title="Sleep"
        values={values}
        span={span}
        min={0}
        max={100}
        baseline={0}
        line={trend.line}
        selected={selected === today ? null : selected}
        describe={(v) => `${Math.round(v)} ${sleepLabel(Math.round(v))}`}
        onPick={onPick}
      />
      <div className="flex items-end justify-between gap-3">
        <p className="font-mono text-xs text-muted">
          {nights.isPending
            ? "Loading…"
            : shown.length === 0
              ? "No nights in these dates"
              : `${spanDays(span)}-day average ${Math.round(mean((n) => n.score))}, ${formatHours(mean((n) => n.asleepS))} a night${trend.line ? trendChange(values, span, signed) : ""}`}
        </p>
        <Link href="/readiness/sleep" className="shrink-0 text-xs font-semibold text-accent">
          Details
        </Link>
      </div>
      <ErrorText>{nights.isError && "Could not load your sleep."}</ErrorText>
    </>
  );
}
