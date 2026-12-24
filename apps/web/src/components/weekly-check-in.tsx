"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { Button, ErrorText, Select } from "@/components/ui";
import { api, ok } from "@/lib/api";
import {
  areaScore,
  checkInDue,
  LIFE_AREA_NAMES,
  LIFE_AREAS,
  LIFE_SCORE_MAX,
  type LifeArea,
  partsOf,
  WEEKDAY_NAMES,
} from "@/lib/life-areas";
import { useProfile } from "@/lib/profile";
import { dayKey } from "@/lib/schedule";
import {
  type CheckInBody,
  formatChange,
  formatLife,
  useCheckInDue,
  useDeleteWeeklyCheckIn,
  useSaveWeeklyCheckIn,
  useWeeklyCheckIns,
  type WeeklyCheckIn as CheckIn,
} from "@/lib/weekly-check-in";

const SCORES = Array.from({ length: LIFE_SCORE_MAX }, (_, i) => i + 1);
const dateLabel = new Intl.DateTimeFormat(undefined, { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
const formatDay = (d: string) => dateLabel.format(new Date(`${d}T00:00:00Z`));

/** Ten buttons, 1 to 10. */
function ScoreRow({ label, value, onPick, disabled }: { label: string; value: number | null; onPick: (n: number) => void; disabled?: boolean }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-10 gap-1">
      {SCORES.map((n) => {
        const selected = value === n;
        return (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onClick={() => onPick(n)}
            className={`rounded-md border py-1.5 font-mono text-sm font-semibold ${
              selected ? "border-accent bg-accent-soft text-accent" : "border-line hover:bg-raised"
            }`}
          >
            {n}
          </button>
        );
      })}
    </div>
  );
}

type Draft = Record<LifeArea, { score: number | null; parts: Record<string, number | null>; detail: boolean }>;

const draftOf = (c: CheckIn | undefined): Draft =>
  Object.fromEntries(
    LIFE_AREA_NAMES.map((a) => {
      const saved = c?.areas[a];
      const parts = saved?.parts ?? {};
      return [a, { score: saved && !saved.parts ? saved.score : null, parts, detail: Boolean(saved?.parts) }];
    }),
  ) as Draft;

function bodyOf(d: Draft): CheckInBody {
  const body: CheckInBody = {};
  for (const a of LIFE_AREA_NAMES) {
    const { score, parts, detail } = d[a];
    const given = Object.fromEntries(Object.entries(parts).filter((e): e is [string, number] => e[1] != null));
    if (detail && Object.keys(given).length) body[a] = { parts: given };
    else if (!detail && score != null) body[a] = { score };
  }
  return body;
}

/** This week's check-in: a score per area, or per sub-area for more detail. */
function CheckInForm({ day, saved, onDone }: { day: string; saved: CheckIn | undefined; onDone: () => void }) {
  const [draft, setDraft] = useState(() => draftOf(saved));
  const save = useSaveWeeklyCheckIn();
  const remove = useDeleteWeeklyCheckIn();
  const body = bodyOf(draft);
  const set = (a: LifeArea, patch: Partial<Draft[LifeArea]>) => setDraft({ ...draft, [a]: { ...draft[a], ...patch } });

  return (
    <section className="flex flex-col gap-5 rounded-xl border border-line bg-surface p-4 md:p-5">
      <div className="flex flex-col gap-1">
        <h2 className="label">{formatDay(day)}</h2>
        <p className="text-base font-semibold">How did this week go?</p>
        <p className="text-sm text-muted">1 is poor, 10 is great. Skip any area you like.</p>
      </div>
      {LIFE_AREA_NAMES.map((a) => {
        const { label, parts } = LIFE_AREAS[a];
        const d = draft[a];
        const average = areaScore({ parts: d.parts });
        return (
          <div key={a} className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold">
                {label}
                {d.detail && average != null && <span className="ml-2 font-mono text-muted">{formatLife(average)}</span>}
              </h3>
              <button type="button" onClick={() => set(a, { detail: !d.detail })} className="text-sm font-medium text-accent">
                {d.detail ? "Score as a whole" : "Score in detail"}
              </button>
            </div>
            {d.detail ? (
              <div className="flex flex-col gap-2 border-l-2 border-line pl-3">
                {Object.entries(parts).map(([p, partLabel]) => (
                  <div key={p} className="flex flex-col gap-1">
                    <span className="text-xs text-muted">{partLabel}</span>
                    <ScoreRow
                      label={`${label}: ${partLabel}`}
                      value={d.parts[p] ?? null}
                      onPick={(n) => set(a, { parts: { ...d.parts, [p]: d.parts[p] === n ? null : n } })}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <ScoreRow label={label} value={d.score} onPick={(n) => set(a, { score: d.score === n ? null : n })} />
            )}
          </div>
        );
      })}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          disabled={save.isPending || Object.keys(body).length === 0}
          onClick={() => save.mutate({ day, body }, { onSuccess: onDone })}
        >
          {save.isPending ? "Saving…" : "Save check-in"}
        </Button>
        {saved && (
          <Button type="button" variant="secondary" onClick={onDone}>
            Cancel
          </Button>
        )}
        {saved && (
          <Button type="button" variant="danger" disabled={remove.isPending} onClick={() => remove.mutate(day, { onSuccess: onDone })}>
            Delete
          </Button>
        )}
      </div>
      <ErrorText>{(save.isError || remove.isError) && "Could not save. Try again."}</ErrorText>
    </section>
  );
}

type Axis = { key: string; label: string; value: (c: CheckIn) => number | null };

const AREA_AXES: Axis[] = LIFE_AREA_NAMES.map((a) => ({ key: a, label: LIFE_AREAS[a].label, value: (c) => c.areas[a]?.score ?? null }));
// A sub-area left blank takes its area's score.
const PART_AXES: Axis[] = LIFE_AREA_NAMES.flatMap((a) =>
  partsOf(a).map((p) => ({
    key: `${a}.${p}`,
    label: (LIFE_AREAS[a].parts as Record<string, string>)[p],
    value: (c: CheckIn) => c.areas[a]?.parts?.[p] ?? c.areas[a]?.score ?? null,
  })),
);

const SIZE = 320;
const R = 108;
const C = SIZE / 2;

/**
 * Spider chart of one check-in (solid, accent) over the one before it
 * (dashed, grey). Rings mark 2, 4, 6, 8 and 10.
 */
function Radar({ current, previous, axes }: { current: CheckIn; previous: CheckIn | undefined; axes: Axis[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const angle = (i: number) => (i / axes.length) * 2 * Math.PI - Math.PI / 2;
  const point = (i: number, v: number) => [C + Math.cos(angle(i)) * (v / LIFE_SCORE_MAX) * R, C + Math.sin(angle(i)) * (v / LIFE_SCORE_MAX) * R];
  const shape = (c: CheckIn) => axes.map((a, i) => point(i, a.value(c) ?? 0).join(",")).join(" ");
  const shown = hover ?? null;
  const tip = shown !== null && (() => {
    const a = axes[shown];
    const now = a.value(current);
    const before = previous && a.value(previous);
    return `${a.label}: ${now == null ? "not scored" : formatLife(now)}${before != null && now != null ? ` (${formatChange(now - before)} on last)` : ""}`;
  })();

  return (
    <div className="flex flex-col items-center gap-2">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="w-full max-w-sm overflow-visible" role="img" aria-label="Scores by area">
        {[2, 4, 6, 8, 10].map((v) => (
          <polygon key={v} points={axes.map((_, i) => point(i, v).join(",")).join(" ")} className="fill-none stroke-line" />
        ))}
        {axes.map((a, i) => {
          const [x, y] = point(i, LIFE_SCORE_MAX);
          const [lx, ly] = point(i, LIFE_SCORE_MAX * 1.18);
          const anchor = Math.abs(lx - C) < 4 ? "middle" : lx > C ? "start" : "end";
          return (
            <g key={a.key}>
              <line x1={C} y1={C} x2={x} y2={y} className="stroke-line" />
              <text x={lx} y={ly} dy="0.32em" textAnchor={anchor} className={`fill-current ${axes.length > 6 ? "text-[10px]" : "text-[12px] font-medium"}`}>
                {a.label}
              </text>
            </g>
          );
        })}
        {previous && (
          <polygon points={shape(previous)} className="fill-none stroke-muted" strokeWidth={2} strokeDasharray="4 3" strokeLinejoin="round" />
        )}
        <polygon points={shape(current)} className="fill-accent/15 stroke-accent" strokeWidth={2} strokeLinejoin="round" />
        {axes.map((a, i) => {
          const v = a.value(current);
          if (v == null) return null;
          const [x, y] = point(i, v);
          return (
            <g key={a.key}>
              <circle cx={x} cy={y} r={4} className={`fill-accent stroke-surface ${hover === i ? "stroke-[3]" : "stroke-2"}`} />
              {/* Bigger than the dot, so it's easy to hover or tap. */}
              <circle
                cx={x}
                cy={y}
                r={14}
                tabIndex={0}
                aria-label={`${a.label}: ${formatLife(v)}`}
                className="cursor-pointer fill-transparent outline-none"
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                onClick={() => setHover(i)}
              />
            </g>
          );
        })}
      </svg>
      <p className="h-5 font-mono text-xs" aria-live="polite">
        {tip || ""}
      </p>
      <div className="flex flex-wrap justify-center gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-accent" /> {formatDay(current.day)}
        </span>
        {previous && (
          <span className="flex items-center gap-1.5">
            <span className="w-4 border-t-2 border-dashed border-muted" /> {formatDay(previous.day)}
          </span>
        )}
      </div>
    </div>
  );
}

/** Each check-in's area scores and how they moved from the one before. Newest first. */
function History({ checkIns, selected, onPick }: { checkIns: CheckIn[]; selected: string; onPick: (day: string) => void }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="label">Week over week</h2>
      <div className="overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="px-3 py-2 font-medium">Week of</th>
              {LIFE_AREA_NAMES.map((a) => (
                <th key={a} className="px-3 py-2 text-right font-medium">
                  {LIFE_AREAS[a].label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {checkIns
              .map((c, i) => ({ c, before: checkIns[i - 1] }))
              .reverse()
              .map(({ c, before }) => (
                <tr
                  key={c.day}
                  onClick={() => onPick(c.day)}
                  className={`cursor-pointer border-t border-line ${selected === c.day ? "bg-accent-soft" : "hover:bg-raised"}`}
                >
                  <td className="px-3 py-2">
                    <button type="button" className="text-left font-medium" aria-pressed={selected === c.day}>
                      {formatDay(c.day)}
                    </button>
                  </td>
                  {LIFE_AREA_NAMES.map((a) => {
                    const now = c.areas[a]?.score ?? null;
                    const was = before?.areas[a]?.score ?? null;
                    return (
                      <td key={a} className="px-3 py-2 text-right font-mono whitespace-nowrap">
                        {now == null ? (
                          <span className="text-muted">–</span>
                        ) : (
                          <>
                            {formatLife(now)}
                            {was != null && <span className="ml-1.5 text-xs text-muted">{formatChange(now - was)}</span>}
                          </>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function DayPicker() {
  const profile = useProfile();
  const queryClient = useQueryClient();
  const [error, setError] = useState(false);
  if (!profile.data) return null;
  return (
    <label className="flex items-center gap-2 self-start text-sm whitespace-nowrap text-muted">
      Check-in day
      <Select
        className="w-auto!"
        value={profile.data.checkInDay}
        onChange={async (e) => {
          setError(false);
          try {
            await ok(api.profile.$patch({ json: { checkInDay: Number(e.target.value) } }));
            await queryClient.invalidateQueries({ queryKey: ["profile"] });
          } catch {
            setError(true);
          }
        }}
      >
        {WEEKDAY_NAMES.map((name, i) => (
          <option key={name} value={i}>
            {name}
          </option>
        ))}
      </Select>
      {error && <span className="text-danger">Not saved</span>}
    </label>
  );
}

/** The weekly check-in page: this week's scores, a spider chart, and every week since. */
export function WeeklyCheckIns() {
  const profile = useProfile();
  const checkIns = useWeeklyCheckIns();
  const [picked, setPicked] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [detail, setDetail] = useState(false);

  if (checkIns.isError || profile.isError) return <ErrorText>Could not load check-ins. Reload to try again.</ErrorText>;
  if (!checkIns.data || !profile.data) return <p className="text-sm text-muted">Loading…</p>;

  const list = checkIns.data;
  const today = dayKey(new Date(), profile.data.timezone);
  const { due } = checkInDue(today, profile.data.checkInDay, list.at(-1)?.day);
  const latest = list.at(-1);
  // A new check-in is for today; otherwise this week's latest is edited in place.
  const formDay = due || !latest ? today : latest.day;
  const showForm = due || editing || list.length === 0;
  const index = picked ? list.findIndex((c) => c.day === picked) : list.length - 1;
  const current = list[index];
  const hasParts = list.some((c) => LIFE_AREA_NAMES.some((a) => c.areas[a]?.parts));

  return (
    <>
      <DayPicker />
      {showForm ? (
        <CheckInForm key={formDay} day={formDay} saved={list.find((c) => c.day === formDay)} onDone={() => setEditing(false)} />
      ) : (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4">
          <p className="text-sm">This week&apos;s check-in is done.</p>
          <Button type="button" variant="secondary" onClick={() => setEditing(true)}>
            Edit
          </Button>
        </div>
      )}
      {current && (
        <section className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 md:p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="label">Scores</h2>
            {hasParts && (
              <div role="radiogroup" aria-label="Show" className="flex rounded-lg border border-line p-0.5 text-xs font-medium">
                {[false, true].map((d) => (
                  <button
                    key={String(d)}
                    type="button"
                    role="radio"
                    aria-checked={detail === d}
                    onClick={() => setDetail(d)}
                    className={`rounded-md px-2.5 py-1 ${detail === d ? "bg-raised text-foreground" : "text-muted"}`}
                  >
                    {d ? "Sub-areas" : "Areas"}
                  </button>
                ))}
              </div>
            )}
          </div>
          <Radar current={current} previous={list[index - 1]} axes={detail && hasParts ? PART_AXES : AREA_AXES} />
        </section>
      )}
      {list.length > 0 && <History checkIns={list} selected={current?.day ?? ""} onPick={setPicked} />}
    </>
  );
}

/** Dashboard card: shows from the check-in day until the week's check-in is done. */
export function CheckInDueCard() {
  const state = useCheckInDue();
  if (!state?.due) return null;
  return (
    <Link
      href="/readiness/weekly"
      className="flex items-center gap-3 rounded-xl border border-accent bg-accent-soft p-4 hover:bg-raised md:p-4.5"
    >
      <span className="flex size-9 items-center justify-center rounded-lg border border-line bg-raised text-accent">
        <Icon name="readiness" size={17} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-semibold">Weekly check-in</span>
        <span className="text-[0.8125rem] text-muted">Score health, finance, connection and pursuit.</span>
      </span>
      <Icon name="chevron" size={16} className="text-muted" />
    </Link>
  );
}

/** Readiness page link to the weekly check-in, with the latest scores. */
export function WeeklyCheckInLink() {
  const checkIns = useWeeklyCheckIns();
  const latest = checkIns.data?.at(-1);
  return (
    <Link href="/readiness/weekly" className="flex items-center gap-3 rounded-xl border border-line bg-surface p-4 hover:bg-raised">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-semibold">Weekly check-in</span>
        <span className="truncate font-mono text-xs text-muted">
          {latest
            ? LIFE_AREA_NAMES.map((a) => `${LIFE_AREAS[a].label} ${latest.areas[a] ? formatLife(latest.areas[a]!.score!) : "–"}`).join(" · ")
            : "Health, finance, connection and pursuit, once a week."}
        </span>
      </span>
      <Icon name="chevron" size={16} className="text-muted" />
    </Link>
  );
}
