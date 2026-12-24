"use client";

import { useQuery } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { LinkRow } from "@/components/link-row";
import { ProgressChart } from "@/components/progress-chart";
import { ScoreParts, ScoreRing } from "@/components/score";
import { ErrorText } from "@/components/ui";
import { api, ok } from "@/lib/api";
import { ageGap, HEALTH_PARTS, type HealthPart, healthHeadline, healthLabel, MIN_PARTS } from "@/lib/health";
import { formatHours } from "@/lib/sleep";

type Health = InferResponseType<(typeof api)["health-score"]["$get"], 200>;

/** Worked out from nearly everything, so it is read again each time a page shows it. */
export function useHealth() {
  return useQuery({
    queryKey: ["health-score"],
    queryFn: async () => (await ok(api["health-score"].$get())).json(),
    staleTime: 0,
  });
}

/** What a part's score came from, e.g. "165 min over 3.5 days a week". */
function partDetail({ details: d }: Health, part: HealthPart) {
  switch (part) {
    case "cardio":
      return d.cardio && `VO2 max ${Number(d.cardio.vo2.toFixed(1))}${d.cardio.estimated ? ", estimated" : ""}`;
    case "activity":
      return d.activity && `${d.activity.minutesPerWeek} min over ${d.activity.daysPerWeek} days a week`;
    case "sleep":
      return d.sleep && `${formatHours(d.sleep.asleepS)} a night`;
    case "body":
      if (!d.body) return null;
      if (d.body.by === "waist") return `Waist is ${Math.round(d.body.value * 100)}% of height`;
      return d.body.by === "bodyFat" ? `${Number((d.body.value * 100).toFixed(1))}% body fat` : `BMI ${d.body.value.toFixed(1)}`;
    case "strength":
      return d.strength === null ? null : `Strength score ${d.strength}`;
    case "mind":
      return "Last 14 days";
  }
}

const missingLabel = { sex: "sex", birthDate: "date of birth", height: "height" } as const;

/** Health page: the score, what makes it up, fitness age and the trend. */
export function HealthScore() {
  const health = useHealth();
  if (health.isError) return <ErrorText>Could not load your score. Reload to try again.</ErrorText>;
  if (!health.data) return <p className="text-sm text-muted">Loading…</p>;
  const h = health.data;
  const scores = h.history.filter((p) => p.score !== null);

  return (
    <>
      <section aria-label="Score" className="flex flex-col gap-5 rounded-xl border border-line bg-surface p-4 md:p-5">
        {h.score !== null ? (
          <p className="text-base font-medium">{healthHeadline(h.parts)}</p>
        ) : (
          <p className="text-sm text-muted">
            Your score needs {MIN_PARTS} of the parts below. You have {h.parts.length}.
          </p>
        )}
        {h.parts.length > 0 && (
          <div className="flex flex-col items-center gap-5 sm:flex-row">
            {h.score !== null && <ScoreRing score={h.score} label={healthLabel(h.score)} size={140} />}
            <ScoreParts parts={h.parts.map((p) => ({ key: p.part, label: HEALTH_PARTS[p.part].label, score: p.score, detail: partDetail(h, p.part) }))} />
          </div>
        )}
        {h.missingParts.length > 0 && (
          <ul className="flex flex-col divide-y divide-line border-t border-line" aria-label="Not counted yet">
            {h.missingParts.map((p) => (
              <li key={p}>
                <Link href={HEALTH_PARTS[p].href} className="flex min-h-12 items-center gap-3 py-2 hover:text-accent">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-sm font-medium">{HEALTH_PARTS[p].label}</span>
                    <span className="text-xs text-muted">{HEALTH_PARTS[p].add}</span>
                  </span>
                  <Icon name="chevron" size={16} className="text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Fitness age" className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-4 md:p-5">
        <h2 className="text-base font-semibold">Fitness age</h2>
        {h.fitnessAge !== null && h.age !== null ? (
          <>
            <p className="flex items-baseline gap-3">
              <span className="font-mono text-4xl font-medium tracking-tight">{h.fitnessAge}</span>
              <span className="text-sm text-muted">{ageGap(h.fitnessAge, h.age)}</span>
            </p>
            <p className="text-sm text-muted">
              You&apos;re {h.age}. This is the age your VO2 max is typical of.
              {h.details.cardio?.estimated && " It's estimated from your waist, resting heart rate and workouts. Log a VO2 max for a better number."}
            </p>
          </>
        ) : h.missing.some((m) => m !== "height") ? (
          <p className="text-sm text-muted">
            Add your{" "}
            {h.missing
              .filter((m) => m !== "height")
              .map((m) => missingLabel[m])
              .join(" and ")}{" "}
            on your{" "}
            <Link href="/profile" className="font-medium text-accent">
              Profile
            </Link>{" "}
            first.
          </p>
        ) : (
          <p className="text-sm text-muted">
            Log your{" "}
            <Link href="/readiness/heart" className="font-medium text-accent">
              VO2 max
            </Link>
            , or your waist and resting heart rate.
          </p>
        )}
      </section>

      {scores.length > 1 && (
        <section aria-label="Trend" className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 md:p-5">
          <h2 className="text-base font-semibold">Last 12 weeks</h2>
          <ProgressChart
            points={scores.map((p) => ({ date: new Date(`${p.day}T12:00:00`), value: p.score!, label: "" }))}
            title="Health score"
            format={(v) => String(Math.round(v))}
            formatDate={(d) => new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }).format(d)}
          />
        </section>
      )}
      <p className="text-xs text-muted">
        The score only uses what you log, and leaves out what you don&apos;t. It&apos;s a guide to your habits, not medical advice.
      </p>
    </>
  );
}

/** Dashboard card across the top: score, headline and fitness age. */
export function HealthCard() {
  const { data: h, isError } = useHealth();
  if (isError) return <ErrorText>Could not load your health score.</ErrorText>;
  // Holds its place while loading so the page doesn't jump.
  if (!h) return <div className="h-32 rounded-xl border border-line bg-surface" aria-hidden="true" />;
  return (
    <Link href="/readiness/health" className="flex items-center gap-4 rounded-xl border border-line bg-surface p-4 hover:bg-raised md:gap-6 md:p-5">
      {h.score !== null && <ScoreRing score={h.score} size={96} />}
      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="label text-muted">Health score</span>
        {h.score !== null ? (
          <>
            <span className="text-lg font-semibold tracking-tight">{healthLabel(h.score)}</span>
            <span className="text-sm text-muted">{healthHeadline(h.parts)}</span>
          </>
        ) : (
          <span className="text-sm text-muted">
            {h.parts.length} of {MIN_PARTS} parts logged. See what to add →
          </span>
        )}
      </span>
      {h.fitnessAge !== null && h.age !== null && (
        <span className="flex shrink-0 flex-col items-end gap-0.5 text-right">
          <span className="label text-muted">Fitness age</span>
          <span className="font-mono text-3xl font-medium tracking-tight">{h.fitnessAge}</span>
          <span className="text-xs text-muted">{ageGap(h.fitnessAge, h.age)}</span>
        </span>
      )}
    </Link>
  );
}

/** Readiness page link to the score. */
export function HealthLink() {
  const h = useHealth().data;
  return (
    <LinkRow
      href="/readiness/health"
      title="Health score"
      detail={
        !h
          ? " "
          : h.score === null
            ? `${h.parts.length} of ${MIN_PARTS} parts logged`
            : [`${h.score} ${healthLabel(h.score)}`, ...(h.fitnessAge === null ? [] : [`Fitness age ${h.fitnessAge}`])].join(" · ")
      }
    />
  );
}
