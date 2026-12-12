"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { reveal, useLogRequest } from "@/lib/quick-log";
import { Icon } from "@/components/icons";
import { Button, ErrorText, Textarea } from "@/components/ui";
import { addDays, dayLabel } from "@/lib/schedule";
import { formatMood, MOODS, moodLabel, useCheckIn, useMoodOn, useMoods, useToday } from "@/lib/mood";

/** Five buttons, -2 (awful) to 2 (great). */
export function MoodPicker({
  value,
  disabled,
  onPick,
  compact = false,
}: {
  value: number | null;
  disabled?: boolean;
  onPick: (score: number) => void;
  compact?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label="Mood" className="grid grid-cols-5 gap-1.5">
      {MOODS.map((m) => {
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
            <span className="font-mono text-base font-semibold">{formatMood(m.score)}</span>
            <span className={`${compact ? "text-[0.625rem]" : "text-xs"} text-muted`}>{m.label}</span>
          </button>
        );
      })}
    </div>
  );
}

const HISTORY_DAYS = 30;

/** Recovery page: a day's check-in with an optional note (today unless another day is picked), then the last 30 days. */
export function MoodCard() {
  const today = useToday();
  const moods = useMoods(HISTORY_DAYS);
  const [picked, setPicked] = useState<string | null>(null);
  if (!today) return null;
  const day = picked ?? today;

  return (
    <>
      <DayCheckIn key={day} day={day} today={today} onDay={(d) => setPicked(d === today ? null : d)} />
      <section className="flex flex-col gap-3">
        <h2 className="label">Last {HISTORY_DAYS} days</h2>
        <MoodHistory days={moods.data ?? []} today={today} selected={day} onPick={(d) => setPicked(d === today ? null : d)} />
        <ErrorText>{moods.isError && "Could not load check-ins."}</ErrorText>
      </section>
    </>
  );
}

/** The score and note for one day, with arrows to step to other days. */
function DayCheckIn({ day, today, onDay }: { day: string; today: string; onDay: (day: string) => void }) {
  const mood = useMoodOn(day);
  const checkIn = useCheckIn();
  const saved = mood.data ?? null;
  const [note, setNote] = useState<string | null>(null);
  const shownNote = note ?? saved?.note ?? "";
  const isToday = day === today;
  const save = (score: number) => checkIn.mutate({ day, score, note: shownNote.trim() || null });
  const step = "flex size-9 items-center justify-center rounded-md hover:bg-raised disabled:opacity-30 disabled:hover:bg-transparent";

  return (
    <section className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4 md:p-5">
      <div className="flex items-start gap-1">
        <div className="flex flex-1 flex-col gap-1">
          <h2 className="label">{dayLabel(day, today)}</h2>
          <p className="text-base font-semibold">
            {saved ? `Feeling ${moodLabel(saved.score).toLowerCase()}` : isToday ? "How are you feeling?" : "How were you feeling?"}
          </p>
        </div>
        <button type="button" aria-label="Previous day" onClick={() => onDay(addDays(day, -1))} className={step}>
          <Icon name="chevron" size={16} className="rotate-180" />
        </button>
        <button type="button" aria-label="Next day" disabled={isToday} onClick={() => onDay(addDays(day, 1))} className={step}>
          <Icon name="chevron" size={16} />
        </button>
      </div>
      <MoodPicker value={saved?.score ?? null} disabled={checkIn.isPending || mood.isPending} onPick={save} />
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
      {saved && note !== null && note !== (saved.note ?? "") && (
        <div>
          <Button type="button" variant="secondary" disabled={checkIn.isPending} onClick={() => save(saved.score)}>
            {checkIn.isPending ? "Saving…" : "Save note"}
          </Button>
        </div>
      )}
      {!isToday && (
        <button type="button" onClick={() => onDay(today)} className="self-start text-sm font-medium text-accent">
          Back to today
        </button>
      )}
      <ErrorText>{(checkIn.isError && "Could not save. Try again.") || (mood.isError && "Could not load this day.")}</ErrorText>
    </section>
  );
}

/** One bar per day from a 0 line: up for a good day, down for a bad one; empty days stay blank. Tap a day to check in for it. */
function MoodHistory({
  days,
  today,
  selected,
  onPick,
}: {
  days: { day: string; score: number; note: string | null }[];
  today: string;
  selected: string;
  onPick: (day: string) => void;
}) {
  const byDay = new Map(days.map((d) => [d.day, d]));
  const keys = Array.from({ length: HISTORY_DAYS }, (_, i) => addDays(today, i - HISTORY_DAYS + 1));
  const label = new Intl.DateTimeFormat(undefined, { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
  const scored = days.filter((d) => d.day >= keys[0]);
  const average = scored.length ? scored.reduce((n, d) => n + d.score, 0) / scored.length : null;
  const browsing = selected !== today;

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
      <div className="relative flex h-24 gap-0.5" role="group" aria-label={`${scored.length} check-ins in the last ${HISTORY_DAYS} days`}>
        <span className="absolute inset-x-0 top-1/2 h-px bg-line" />
        {keys.map((k) => {
          const d = byDay.get(k);
          const tall = d ? Math.max(4, (Math.abs(d.score) / 2) * 50) : 0;
          const on = browsing && selected === k;
          return (
            <button
              key={k}
              type="button"
              aria-pressed={on}
              aria-label={`${label.format(new Date(`${k}T00:00:00Z`))}: ${d ? `${formatMood(d.score)} ${moodLabel(d.score)}${d.note ? ", has a note" : ""}` : "no check-in"}`}
              onClick={() => onPick(k)}
              className={`relative flex-1 rounded-sm ${on ? "bg-raised ring-1 ring-accent" : "hover:bg-raised"}`}
            >
              {d && (
                <span
                  className={`absolute inset-x-0 rounded-sm ${d.score < 0 ? "bg-muted" : "bg-accent"} ${browsing && !on ? "opacity-40" : ""}`}
                  style={d.score < 0 ? { top: "50%", height: `${tall}%` } : { bottom: "50%", height: `${tall}%` }}
                />
              )}
              {/* A dot marks days with a note. */}
              {d?.note && <span className="absolute bottom-0 left-1/2 size-1 -translate-x-1/2 rounded-full bg-foreground/50" />}
            </button>
          );
        })}
      </div>
      <p className="font-mono text-xs text-muted">
        {average === null
          ? "No check-ins yet"
          : `${scored.length} ${scored.length === 1 ? "check-in" : "check-ins"} · average ${formatMood(average, 1)} (${moodLabel(Math.round(average)).toLowerCase()})`}
      </p>
      <p className="text-xs text-muted">Tap a day to see or change it.</p>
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
