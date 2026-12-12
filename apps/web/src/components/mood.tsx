"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { reveal, useLogRequest } from "@/lib/quick-log";
import { Icon } from "@/components/icons";
import { Button, ErrorText, Textarea } from "@/components/ui";
import { addDays, dayLabel } from "@/lib/schedule";
import {
  CHECK_INS,
  type CheckInKind,
  moodLabel,
  scoreLabel,
  useCheckIn,
  useMoods,
  useSaveScore,
  useScoreOn,
  useScores,
  useToday,
} from "@/lib/mood";

/** Five buttons for a check-in's scores: mood −2 (awful) to 2 (great), stress 1 (very low) to 5 (very high). */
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

const HISTORY_DAYS = 30;
const KINDS: CheckInKind[] = ["mood", "stress"];

/** Recovery page: mood and stress for one day (today unless another is picked), then the last 30 days of each. */
export function CheckIns() {
  const today = useToday();
  const [picked, setPicked] = useState<string | null>(null);
  if (!today) return null;
  const day = picked ?? today;
  const pick = (d: string) => setPicked(d === today ? null : d);
  const step = "flex size-9 items-center justify-center rounded-md hover:bg-raised disabled:opacity-30 disabled:hover:bg-transparent";

  return (
    <>
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-1">
          <h2 className="flex-1 text-base font-semibold">{dayLabel(day, today)}</h2>
          {day !== today && (
            <button type="button" onClick={() => pick(today)} className="mr-1 text-sm font-medium text-accent">
              Back to today
            </button>
          )}
          <button type="button" aria-label="Previous day" onClick={() => pick(addDays(day, -1))} className={step}>
            <Icon name="chevron" size={16} className="rotate-180" />
          </button>
          <button type="button" aria-label="Next day" disabled={day === today} onClick={() => pick(addDays(day, 1))} className={step}>
            <Icon name="chevron" size={16} />
          </button>
        </div>
        {KINDS.map((kind) => (
          <DayCheckIn key={`${kind}-${day}`} kind={kind} day={day} today={today} />
        ))}
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="label">Last {HISTORY_DAYS} days</h2>
        {KINDS.map((kind) => (
          <History key={kind} kind={kind} today={today} selected={day} onPick={pick} />
        ))}
        <p className="text-xs text-muted">Tap a day to see or change it.</p>
      </section>
    </>
  );
}

/** One check-in's score and note for a day. */
function DayCheckIn({ kind, day, today }: { kind: CheckInKind; day: string; today: string }) {
  const config = CHECK_INS[kind];
  const saved = useScoreOn(kind, day);
  const save = useSaveScore(kind);
  const current = saved.data ?? null;
  const [note, setNote] = useState<string | null>(null);
  const shownNote = note ?? current?.note ?? "";
  const pick = (score: number) => save.mutate({ day, score, note: shownNote.trim() || null });

  return (
    <section className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4 md:p-5">
      <div className="flex flex-col gap-1">
        <h3 className="label">{config.title}</h3>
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
      {current && note !== null && note !== (current.note ?? "") && (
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

/**
 * One bar per day. Mood grows from a 0 line, up for a good day and down for
 * a bad one; stress grows from the bottom. Empty days stay blank.
 */
function History({
  kind,
  today,
  selected,
  onPick,
}: {
  kind: CheckInKind;
  today: string;
  selected: string;
  onPick: (day: string) => void;
}) {
  const { title, format, diverging, options } = CHECK_INS[kind];
  const scores = useScores(kind, HISTORY_DAYS);
  const days = scores.data ?? [];
  const byDay = new Map(days.map((d) => [d.day, d]));
  const keys = Array.from({ length: HISTORY_DAYS }, (_, i) => addDays(today, i - HISTORY_DAYS + 1));
  const label = new Intl.DateTimeFormat(undefined, { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
  const scored = days.filter((d) => d.day >= keys[0]);
  const average = scored.length ? scored.reduce((n, d) => n + d.score, 0) / scored.length : null;
  const browsing = selected !== today;
  const top = options.at(-1)!.score;

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
      <h3 className="text-sm font-semibold">{title}</h3>
      <div className="relative flex h-24 gap-0.5" role="group" aria-label={`${title}: ${scored.length} check-ins in the last ${HISTORY_DAYS} days`}>
        <span className={`absolute inset-x-0 h-px bg-line ${diverging ? "top-1/2" : "bottom-0"}`} />
        {keys.map((k) => {
          const d = byDay.get(k);
          const on = browsing && selected === k;
          const style = !d
            ? undefined
            : diverging
              ? { [d.score < 0 ? "top" : "bottom"]: "50%", height: `${Math.max(4, (Math.abs(d.score) / top) * 50)}%` }
              : { bottom: 0, height: `${(d.score / top) * 100}%` };
          return (
            <button
              key={k}
              type="button"
              aria-pressed={on}
              aria-label={`${label.format(new Date(`${k}T00:00:00Z`))}: ${d ? `${format(d.score)} ${scoreLabel(kind, d.score)}${d.note ? ", has a note" : ""}` : "no check-in"}`}
              onClick={() => onPick(k)}
              className={`relative flex-1 rounded-sm ${on ? "bg-raised ring-1 ring-accent" : "hover:bg-raised"}`}
            >
              {d && (
                <span
                  className={`absolute inset-x-0 rounded-sm ${diverging && d.score < 0 ? "bg-muted" : "bg-accent"} ${browsing && !on ? "opacity-40" : ""}`}
                  style={style}
                />
              )}
              {/* A dot marks days with a note. */}
              {d?.note && <span className="absolute top-0 left-1/2 size-1 -translate-x-1/2 rounded-full bg-foreground/50" />}
            </button>
          );
        })}
      </div>
      <p className="font-mono text-xs text-muted">
        {average === null
          ? "No check-ins yet"
          : `${scored.length} ${scored.length === 1 ? "check-in" : "check-ins"} · average ${format(average, 1)} (${scoreLabel(kind, Math.round(average)).toLowerCase()})`}
      </p>
      <ErrorText>{scores.isError && "Could not load check-ins."}</ErrorText>
    </div>
  );
}

/** Dashboard tile: asks how you're feeling until today's check-in is in. */
export function MoodTile({ className = "" }: { className?: string }) {
  const today = useToday();
  const moods = useMoods(1);
  const checkIn = useCheckIn();
  const todays = moods.data?.find((m) => m.day === today) ?? null;
  const ref = useRef<HTMLDivElement>(null);
  useLogRequest("mood", () => reveal(ref.current));
  return (
    <div ref={ref} className={`flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 md:p-4.5 ${className}`}>
      <Link href="/recovery" className="flex items-center gap-2 text-muted hover:text-foreground">
        <Icon name="recovery" size={15} />
        <span className="label">Mood</span>
      </Link>
      {moods.isPending ? (
        <span className="text-sm text-muted">Loading…</span>
      ) : (
        <>
          <span className="text-sm font-medium">
            {todays ? `Feeling ${moodLabel(todays.score).toLowerCase()} today` : "How are you feeling?"}
          </span>
          <MoodPicker
            compact
            value={todays?.score ?? null}
            disabled={checkIn.isPending || !today}
            onPick={(score) => checkIn.mutate({ day: today!, score, note: todays?.note ?? null })}
          />
        </>
      )}
      <ErrorText>{(checkIn.isError && "Could not save. Try again.") || (moods.isError && "Could not load mood.")}</ErrorText>
    </div>
  );
}
