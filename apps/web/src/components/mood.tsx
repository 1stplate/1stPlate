"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { reveal, useLogRequest } from "@/lib/quick-log";
import { Icon } from "@/components/icons";
import { SleepCheckIn } from "@/components/sleep";
import { TrendBars, trendChange, TrendControls, useTrendSettings } from "@/components/trend-bars";
import { Button, ErrorText, Textarea } from "@/components/ui";
import { useRememberedOpen } from "@/lib/collapsed";
import { addDays, dayLabel } from "@/lib/schedule";
import {
  CHECK_INS,
  type CheckInKind,
  scoreLabel,
  useSaveScore,
  useScoreOn,
  useScores,
  useToday,
} from "@/lib/mood";
import { spanDays, type TrendSettings, trendSpan } from "@/lib/trend";

/** Five buttons for a check-in's scores: mood −2 (awful) to 2 (great), stress −2 (very low) to 2 (very high). */
export function ScorePicker({
  kind,
  value,
  disabled,
  onPick,
  compact = false,
}: {
  kind: CheckInKind;
  value: number | null;
  disabled?: boolean;
  onPick: (score: number) => void;
  compact?: boolean;
}) {
  const { title, options, format } = CHECK_INS[kind];
  return (
    <div role="radiogroup" aria-label={title} className="grid grid-cols-5 gap-1.5">
      {options.map((m) => {
        const selected = value === m.score;
        return (
          <button
            key={m.score}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onClick={() => onPick(m.score)}
            className={`flex flex-col items-center gap-1 rounded-lg border ${compact ? "py-1.5" : "py-2.5"} ${
              selected ? "border-accent bg-accent-soft text-accent" : "border-line hover:bg-raised"
            }`}
          >
            <span className="font-mono text-base font-semibold">{format(m.score)}</span>
            <span className={`${compact ? "text-[0.625rem]" : "text-xs"} text-center leading-tight text-muted`}>{m.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export const MoodPicker = (props: Omit<Parameters<typeof ScorePicker>[0], "kind">) => <ScorePicker kind="mood" {...props} />;

const KINDS: CheckInKind[] = ["mood", "stress"];

/**
 * Readiness page: mood, stress and sleep for one day (today unless another is
 * picked). One already logged shows as its trend; Change opens it again. The
 * section can be collapsed to its header.
 */
export function CheckIns() {
  const today = useToday();
  const [picked, setPicked] = useState<string | null>(null);
  const [open, toggle] = useRememberedOpen("1stplate:readiness-today-open");
  const [trend, setTrend] = useTrendSettings();
  if (!today) return null;
  const day = picked ?? today;
  const pick = (d: string) => setPicked(d === today ? null : d);
  const step = "flex size-9 items-center justify-center rounded-md hover:bg-raised disabled:opacity-30 disabled:hover:bg-transparent";

  return (
    <section aria-label="Check-ins" className="flex flex-col gap-4">
      <div className="flex items-center gap-1">
        <button type="button" aria-expanded={open} onClick={toggle} className="-my-1 flex min-h-9 flex-1 items-center gap-2 text-left">
          <Icon name="chevron" size={16} className={`shrink-0 text-muted transition-transform ${open ? "rotate-90" : ""}`} />
          <h2 className="text-base font-semibold">{dayLabel(day, today)}</h2>
        </button>
        {open && day !== today && (
          <button type="button" onClick={() => pick(today)} className="mr-1 text-sm font-medium text-accent">
            Back to today
          </button>
        )}
        {open && (
          <>
            <button type="button" aria-label="Previous day" onClick={() => pick(addDays(day, -1))} className={step}>
              <Icon name="chevron" size={16} className="rotate-180" />
            </button>
            <button type="button" aria-label="Next day" disabled={day === today} onClick={() => pick(addDays(day, 1))} className={step}>
              <Icon name="chevron" size={16} />
            </button>
          </>
        )}
      </div>
      {open && (
        <>
          <TrendControls settings={trend} today={today} onChange={setTrend} />
          {KINDS.map((kind) => (
            <CheckInCard key={`${kind}-${day}`} kind={kind} day={day} today={today} trend={trend} onPick={pick} />
          ))}
          <SleepCheckIn key={`sleep-${day}`} day={day} today={today} trend={trend} onPick={pick} />
        </>
      )}
    </section>
  );
}

/** One check-in: its trend once the day is logged, else the picker. Either can switch to the other. */
function CheckInCard({
  kind,
  day,
  today,
  trend,
  onPick,
}: {
  kind: CheckInKind;
  day: string;
  today: string;
  trend: TrendSettings;
  onPick: (day: string) => void;
}) {
  const saved = useScoreOn(kind, day);
  // Null until the person switches: then the trend shows once the day is logged.
  const [view, setView] = useState<"log" | "trend" | null>(null);
  if (saved.isPending) return <div className="h-44 rounded-xl border border-line bg-surface" />;
  const shown = view ?? (saved.data ? "trend" : "log");
  const switcher = (label: string, to: "log" | "trend") => (
    <button type="button" onClick={() => setView(to)} className="-my-1 flex min-h-8 items-center rounded-md px-2 text-xs font-semibold text-accent hover:bg-raised">
      {label}
    </button>
  );
  return shown === "trend" ? (
    <History kind={kind} today={today} selected={day} picked={saved.data ?? null} trend={trend} onPick={onPick} action={switcher(saved.data ? "Change" : "Log", "log")} />
  ) : (
    <DayCheckIn kind={kind} day={day} today={today} onPicked={() => setView("log")} onTrend={() => setView("trend")} />
  );
}

/** One check-in's score and note for a day. */
function DayCheckIn({
  kind,
  day,
  today,
  onPicked,
  onTrend,
}: {
  kind: CheckInKind;
  day: string;
  today: string;
  /** Called on picking a score, so the card stays open for a note. */
  onPicked: () => void;
  /** Show the trend instead; Done saves a changed note first. */
  onTrend: () => void;
}) {
  const config = CHECK_INS[kind];
  const saved = useScoreOn(kind, day);
  const save = useSaveScore(kind);
  const current = saved.data ?? null;
  const [note, setNote] = useState<string | null>(null);
  const shownNote = note ?? current?.note ?? "";
  const noteChanged = !!current && note !== null && note !== (current.note ?? "");
  const pick = (score: number) => {
    onPicked();
    save.mutate({ day, score, note: shownNote.trim() || null });
  };

  return (
    <section className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4 md:p-5">
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <h3 className="label">{config.title}</h3>
          <button
            type="button"
            disabled={save.isPending}
            onClick={() => (noteChanged ? save.mutate({ day, score: current!.score, note: shownNote.trim() || null }, { onSuccess: onTrend }) : onTrend())}
            className="-my-1 flex min-h-8 items-center rounded-md px-2 text-xs font-semibold text-accent hover:bg-raised"
          >
            {current ? "Done" : "Trend"}
          </button>
        </div>
        <p className="text-base font-semibold">
          {current ? config.answer(scoreLabel(kind, current.score)) : config.question(day === today)}
        </p>
      </div>
      <ScorePicker kind={kind} value={current?.score ?? null} disabled={save.isPending || saved.isPending} onPick={pick} />
      <label className="flex flex-col gap-1 text-sm font-medium">
        Note
        <Textarea
          rows={2}
          maxLength={500}
          placeholder="Optional: what's behind it?"
          value={shownNote}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      {noteChanged && (
        <div>
          <Button type="button" variant="secondary" disabled={save.isPending} onClick={() => pick(current.score)}>
            {save.isPending ? "Saving…" : "Save note"}
          </Button>
        </div>
      )}
      <ErrorText>{(save.isError && "Could not save. Try again.") || (saved.isError && "Could not load this day.")}</ErrorText>
    </section>
  );
}

/** A check-in's trend, with the picked day's score and note. The bad side is grey: low mood, high stress. */
function History({
  kind,
  today,
  selected,
  picked,
  trend,
  onPick,
  action,
}: {
  kind: CheckInKind;
  today: string;
  selected: string;
  /** The selected day's check-in. */
  picked: { score: number; note: string | null } | null;
  trend: TrendSettings;
  onPick: (day: string) => void;
  action?: React.ReactNode;
}) {
  const { title, format, higherIsBetter, options } = CHECK_INS[kind];
  const span = trendSpan(trend, today);
  const scores = useScores(kind, span);
  const values = (scores.data ?? []).filter((d) => d.day >= span.from && d.day <= span.to).map((d) => ({ day: d.day, value: d.score, note: d.note }));
  const average = values.length ? values.reduce((n, d) => n + d.value, 0) / values.length : null;

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
      <div className="flex items-center gap-2">
        <h3 className="flex-1 text-sm font-semibold">
          {title}
          {picked && (
            <span className="font-normal text-muted">
              {" "}
              · {dayLabel(selected, today)}: {scoreLabel(kind, picked.score)}
            </span>
          )}
        </h3>
        {action}
      </div>
      {picked?.note && <p className="text-sm text-muted">{picked.note}</p>}
      <TrendBars
        title={title}
        values={values}
        span={span}
        min={options[0].score}
        max={options.at(-1)!.score}
        baseline={0}
        line={trend.line}
        selected={selected === today ? null : selected}
        isBad={(v) => (higherIsBetter ? v < 0 : v > 0)}
        describe={(v) => `${format(v, Number.isInteger(v) ? 0 : 1)} ${scoreLabel(kind, Math.round(v))}`}
        onPick={onPick}
      />
      <p className="font-mono text-xs text-muted">
        {scores.isPending
          ? "Loading…"
          : average === null
            ? "No check-ins in these dates"
            : `${spanDays(span)}-day average ${format(average, 1)} (${scoreLabel(kind, Math.round(average)).toLowerCase()})${trend.line ? trendChange(values, span, (v) => format(v, 1)) : ""}`}
      </p>
      <ErrorText>{scores.isError && "Could not load check-ins."}</ErrorText>
    </div>
  );
}

/** Today's score for one check-in, with a compact picker to set it. */
function TodayScore({ kind, today, heading }: { kind: CheckInKind; today: string | undefined; heading?: boolean }) {
  const config = CHECK_INS[kind];
  const saved = useScoreOn(kind, today);
  const save = useSaveScore(kind);
  const current = saved.data ?? null;
  return (
    <div className="flex flex-col gap-2">
      {saved.isPending ? (
        <span className="text-sm text-muted">Loading…</span>
      ) : (
        <>
          <span className="text-sm font-medium">
            {heading && <span className="text-muted">{config.title} · </span>}
            {current ? `${config.answer(scoreLabel(kind, current.score))} today` : config.question(true)}
          </span>
          <ScorePicker
            kind={kind}
            compact
            value={current?.score ?? null}
            disabled={save.isPending || !today}
            onPick={(score) => save.mutate({ day: today!, score, note: current?.note ?? null })}
          />
        </>
      )}
      <ErrorText>{(save.isError && "Could not save. Try again.") || (saved.isError && `Could not load ${kind}.`)}</ErrorText>
    </div>
  );
}

/** A dashboard tile with a link to the Readiness page as its label. */
function ReadinessCard({
  label,
  className,
  logMood,
  children,
}: {
  label: string;
  className: string;
  /** Opens when Mood is picked from the Log menu. */
  logMood: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div ref={ref} className={`flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 md:p-4.5 ${className}`}>
      {logMood && <MoodLogTarget target={ref} />}
      <Link href="/readiness" className="flex items-center gap-2 text-muted hover:text-foreground">
        <Icon name="readiness" size={15} />
        <span className="label">{label}</span>
      </Link>
      {children}
    </div>
  );
}

function MoodLogTarget({ target }: { target: React.RefObject<HTMLDivElement | null> }) {
  useLogRequest("mood", () => reveal(target.current));
  return null;
}

/** Dashboard tile: today's mood or stress. */
export function CheckInTile({ kind, className = "" }: { kind: CheckInKind; className?: string }) {
  const today = useToday();
  return (
    <ReadinessCard label={CHECK_INS[kind].title} className={className} logMood={kind === "mood"}>
      <TodayScore kind={kind} today={today} />
    </ReadinessCard>
  );
}

/** Dashboard tile: today's mood and stress together. */
export function ReadinessTile({ className = "", logMood = true }: { className?: string; logMood?: boolean }) {
  const today = useToday();
  return (
    <ReadinessCard label="Readiness" className={className} logMood={logMood}>
      {KINDS.map((kind) => (
        <TodayScore key={kind} kind={kind} today={today} heading />
      ))}
    </ReadinessCard>
  );
}
