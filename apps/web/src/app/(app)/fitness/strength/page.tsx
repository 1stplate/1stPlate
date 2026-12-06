"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Button, ErrorText, PageHeader } from "@/components/ui";
import { useProfile } from "@/lib/profile";
import { GROUP_NAMES, LEVEL_NAMES, LEVELS, type Level } from "@/lib/strength";
import { type StrengthLift, type StrengthSummary, useStrength, useSubmitReview, useWithdrawReview } from "@/lib/strength-api";
import { formatWeight, type UnitSystem, weightUnit } from "@/lib/units";

const missingLabels: Record<string, string> = { sex: "sex", birthDate: "date of birth", bodyweight: "a bodyweight" };

export default function StrengthPage() {
  const strength = useStrength();
  const profile = useProfile();
  const data = strength.data;
  const unit = profile.data?.unitSystem;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Strength" />
      <ErrorText>{(strength.isError || profile.isError) && "Could not load your levels. Reload to try again."}</ErrorText>
      {(strength.isPending || profile.isPending) && <p className="text-sm text-muted">Loading…</p>}
      {data && unit && (
        <>
          <Missing data={data} />
          <Score data={data} />
          <Lifts data={data} unit={unit} />
          <p className="text-xs text-muted">
            Levels compare your best estimated one-rep max with raw powerlifting competitors of your sex and bodyweight.
            Advanced means stronger than a quarter of them; Elite, stronger than three quarters. Standards from{" "}
            <a href="https://www.openpowerlifting.org" target="_blank" rel="noopener noreferrer" className="underline">
              OpenPowerlifting
            </a>{" "}
            data. Other lifts are estimated from squat, bench and deadlift, so treat their levels as a guide.
          </p>
        </>
      )}
    </div>
  );
}

function Missing({ data }: { data: StrengthSummary }) {
  const needed = data.profile.missing.filter((m) => m !== "birthDate" || data.insights);
  if (needed.length === 0) return null;
  const list = needed.map((m) => missingLabels[m]).join(", ").replace(/, ([^,]*)$/, " and $1");
  return (
    <p className="rounded-xl border border-line bg-surface p-3 text-sm">
      Add {list} on your{" "}
      <Link href="/profile" className="font-medium text-accent">
        Profile
      </Link>{" "}
      to see your levels.
    </p>
  );
}

function Score({ data }: { data: StrengthSummary }) {
  if (!data.insights) {
    return (
      <p className="text-sm text-muted">
        Pro adds an overall strength score and levels for your age.{" "}
        <Link href="/profile" className="font-medium text-accent">
          Plans
        </Link>
      </p>
    );
  }
  if (!data.score) return null;
  return (
    <section className="grid grid-cols-2 gap-3">
      <div className="rounded-xl border border-line bg-surface p-4">
        <p className="text-xs text-muted">Strength score</p>
        <p className="text-3xl font-semibold tabular-nums">{data.score.score}</p>
        <p className="text-xs text-muted">{data.score.groups.map((g) => GROUP_NAMES[g]).join(", ")}</p>
      </div>
      {data.scoreForAge && data.profile.age !== null && (
        <div className="rounded-xl border border-line bg-surface p-4">
          <p className="text-xs text-muted">For age {data.profile.age}</p>
          <p className="text-3xl font-semibold tabular-nums">{data.scoreForAge.score}</p>
          <p className="text-xs text-muted">Against lifters your age</p>
        </div>
      )}
    </section>
  );
}

function Lifts({ data, unit }: { data: StrengthSummary; unit: UnitSystem }) {
  if (data.lifts.length === 0) {
    return <p className="text-sm text-muted">Finish a workout with a squat, bench press, deadlift, overhead press, row or pull-up to see your level.</p>;
  }
  return (
    <ul className="flex flex-col gap-3">
      {data.lifts.map((l) => (
        <li key={l.exerciseId} className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
          <LiftRow lift={l} unit={unit} age={data.profile.age} bodyweightKg={data.profile.bodyweightKg} />
        </li>
      ))}
    </ul>
  );
}

const kg = (v: number, unit: UnitSystem) => `${formatWeight(v, unit)} ${weightUnit(unit)}`;

/** A target rounded up to what can be loaded: 2.5 kg or 5 lb steps. */
function target(v: number, unit: UnitSystem) {
  const n = Number(formatWeight(v, unit));
  const step = unit === "imperial" ? 5 : 2.5;
  return `${Math.ceil(n / step) * step} ${weightUnit(unit)}`;
}

function LevelBar({ level }: { level: Level }) {
  const at = LEVELS.indexOf(level);
  return (
    <div className="grid grid-cols-5 gap-1" aria-hidden>
      {LEVELS.map((l, i) => (
        <span key={l} className={`h-1.5 rounded-full ${i <= at ? "bg-accent" : "bg-raised"}`} />
      ))}
    </div>
  );
}

/** The set as logged: "100 kg × 5", or "Bodyweight + 10 kg × 5" for pull-ups. */
function setText(l: StrengthLift, unit: UnitSystem) {
  if (!l.bodyweight) return `${kg(l.set.weightKg, unit)} × ${l.set.reps}`;
  return `${l.set.weightKg > 0 ? `Bodyweight + ${kg(l.set.weightKg, unit)}` : "Bodyweight"} × ${l.set.reps}`;
}

/** The next level's target. For pull-ups, as weight added to bodyweight. */
function nextText(l: StrengthLift, unit: UnitSystem, bodyweightKg: number | null) {
  const next = l.open?.next;
  if (!next) return "";
  if (!l.bodyweight) return ` ${LEVEL_NAMES[next.level]} at ${target(next.kg, unit)}.`;
  const added = next.kg - (bodyweightKg ?? 0);
  return ` ${LEVEL_NAMES[next.level]} at ${added > 0 ? `bodyweight + ${target(added, unit)}` : "bodyweight"} for one rep.`;
}

function LiftRow({ lift: l, unit, age, bodyweightKg }: { lift: StrengthLift; unit: UnitSystem; age: number | null; bodyweightKg: number | null }) {
  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <Link href={`/fitness/exercises/${l.exerciseId}`} className="font-medium hover:underline">
          {l.name}
        </Link>
        <span className="font-mono text-sm tabular-nums" title={l.bodyweight ? "Including bodyweight" : undefined}>
          {kg(l.e1rmKg, unit)}
        </span>
      </div>
      {l.open ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-lg font-semibold">{LEVEL_NAMES[l.open.level]}</span>
            {l.needsReview && <ReviewBadge lift={l} />}
            {l.forAge && age !== null && l.forAge.level !== l.open.level && (
              <span className="text-sm text-muted">
                · {LEVEL_NAMES[l.forAge.level]} for age {age}
              </span>
            )}
          </div>
          <LevelBar level={l.open.level} />
          <p className="text-xs text-muted">
            Best estimate from {setText(l, unit)}
            {l.bodyweight && ", counting bodyweight"}.{nextText(l, unit, bodyweightKg)}
          </p>
          {l.needsReview && !l.verified && <Review lift={l} unit={unit} />}
        </>
      ) : (
        <p className="text-xs text-muted">Best estimate from {setText(l, unit)}.</p>
      )}
    </>
  );
}

function ReviewBadge({ lift: l }: { lift: StrengthLift }) {
  const pending = l.review?.status === "pending";
  const label = l.verified ? "Verified" : pending ? "In review" : "Unverified";
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-xs font-medium ${l.verified ? "bg-accent-soft text-accent" : "border border-line text-muted"}`}
    >
      {label}
    </span>
  );
}

/** Send video of the best set, or show where its review stands. */
function Review({ lift: l, unit }: { lift: StrengthLift; unit: UnitSystem }) {
  const submit = useSubmitReview();
  const withdraw = useWithdrawReview();
  const [file, setFile] = useState<File>();
  const [open, setOpen] = useState(false);
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : undefined), [file]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  if (l.review?.status === "pending") {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
        Video sent. An admin will review it.
        <Button variant="secondary" disabled={withdraw.isPending} onClick={() => withdraw.mutate(l.review!.id)}>
          Withdraw
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 text-sm">
      {l.review?.status === "rejected" && (
        <p className="text-muted">Not approved{l.review.note ? `: ${l.review.note}` : "."} You can send another video.</p>
      )}
      {!open ? (
        <div>
          <Button variant="secondary" onClick={() => setOpen(true)}>
            Verify with video
          </Button>
        </div>
      ) : (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (file) submit.mutate({ setId: l.set.id, file }, { onSuccess: () => setOpen(false) });
          }}
        >
          <p className="text-muted">
            Film the whole set, {setText(l, unit)}, with {l.bodyweight ? "the bar and any added weight" : "the plates"} in view. Up to 200 MB. Deleted after review.
          </p>
          <input
            type="file"
            accept="video/mp4,video/quicktime,video/webm"
            onChange={(e) => setFile(e.target.files?.[0])}
            className="text-sm file:mr-3 file:rounded-md file:border-0 file:bg-raised file:px-2 file:py-1 file:text-foreground"
          />
          {preview && <video src={preview} controls muted className="max-h-64 rounded-lg" />}
          <ErrorText>{submit.error?.message}</ErrorText>
          <div className="flex gap-2">
            <Button type="submit" disabled={!file || submit.isPending}>
              {submit.isPending ? "Uploading…" : "Send for review"}
            </Button>
            <Button type="button" variant="secondary" disabled={submit.isPending} onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
