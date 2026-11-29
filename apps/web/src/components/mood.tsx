"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { Button, ErrorText, Textarea } from "@/components/ui";
import { addDays } from "@/lib/schedule";
import { MOODS, moodLabel, useCheckIn, useMoods, useToday } from "@/lib/mood";

/** Five buttons, 1 (awful) to 5 (great). */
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
            <span className="font-mono text-base font-semibold">{m.score}</span>
            <span className={`${compact ? "text-[0.625rem]" : "text-xs"} text-muted`}>{m.label}</span>
          </button>
        );
      })}
    </div>
  );
}

const HISTORY_DAYS = 30;

/** Recovery page: today's check-in with an optional note, then the last 30 days. */
export function MoodCard() {
  const today = useToday();
  const moods = useMoods(HISTORY_DAYS);
  const checkIn = useCheckIn();
  const todays = moods.data?.find((m) => m.day === today) ?? null;
  const [note, setNote] = useState<string | null>(null);
  const shownNote = note ?? todays?.note ?? "";

  if (!today) return null;
  const save = (score: number) => checkIn.mutate({ day: today, score, note: shownNote.trim() || null });

  return (
    <>
      <section className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4 md:p-5">
        <div className="flex flex-col gap-1">
          <h2 className="label">Today</h2>
          <p className="text-base font-semibold">{todays ? `Feeling ${moodLabel(todays.score).toLowerCase()}` : "How are you feeling?"}</p>
        </div>
        <MoodPicker value={todays?.score ?? null} disabled={checkIn.isPending} onPick={save} />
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
        {todays && note !== null && note !== (todays.note ?? "") && (
          <div>
            <Button type="button" variant="secondary" disabled={checkIn.isPending} onClick={() => save(todays.score)}>
              {checkIn.isPending ? "Saving…" : "Save note"}
            </Button>
          </div>
        )}
        <ErrorText>{(checkIn.isError && "Could not save. Try again.") || (moods.isError && "Could not load check-ins.")}</ErrorText>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="label">Last {HISTORY_DAYS} days</h2>
        <MoodHistory days={moods.data ?? []} today={today} />
      </section>
    </>
  );
}

/** One bar per day, taller for a better mood; empty days stay blank. */
function MoodHistory({ days, today }: { days: { day: string; score: number; note: string | null }[]; today: string }) {
  const byDay = new Map(days.map((d) => [d.day, d]));
  const keys = Array.from({ length: HISTORY_DAYS }, (_, i) => addDays(today, i - HISTORY_DAYS + 1));
  const label = new Intl.DateTimeFormat(undefined, { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
  const scored = days.filter((d) => d.day >= keys[0]);
  const average = scored.length ? scored.reduce((n, d) => n + d.score, 0) / scored.length : null;
  const withNotes = [...scored].reverse().filter((d) => d.note);

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
      <div className="flex h-20 items-end gap-0.5" role="img" aria-label={`${scored.length} check-ins in the last ${HISTORY_DAYS} days`}>
        {keys.map((k) => {
          const d = byDay.get(k);
          return (
            <span
              key={k}
              title={d ? `${label.format(new Date(`${k}T00:00:00Z`))}: ${moodLabel(d.score)}` : undefined}
              className={`flex-1 rounded-sm ${d ? "bg-accent" : "bg-raised"}`}
              style={{ height: d ? `${(d.score / 5) * 100}%` : "6%" }}
            />
          );
        })}
      </div>
      <p className="font-mono text-xs text-muted">
        {average === null
          ? "No check-ins yet"
          : `${scored.length} ${scored.length === 1 ? "check-in" : "check-ins"} · average ${average.toFixed(1)} (${moodLabel(Math.round(average)).toLowerCase()})`}
      </p>
      {withNotes.length > 0 && (
        <ul className="divide-y divide-line border-t border-line">
          {withNotes.slice(0, 7).map((d) => (
            <li key={d.day} className="flex flex-col gap-0.5 py-2 text-sm">
              <span className="text-xs text-muted">
                {label.format(new Date(`${d.day}T00:00:00Z`))} · {moodLabel(d.score)}
              </span>
              <span>{d.note}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Dashboard tile: asks how you're feeling until today's check-in is in. */
export function MoodTile({ className = "" }: { className?: string }) {
  const today = useToday();
  const moods = useMoods(1);
  const checkIn = useCheckIn();
  const todays = moods.data?.find((m) => m.day === today) ?? null;
  return (
    <div className={`flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 md:p-4.5 ${className}`}>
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
