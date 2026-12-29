"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, ErrorText, Field, Input, Select } from "@/components/ui";
import { fitnessAge, vo2FromRun, vo2Percentile } from "@/lib/cardio";
import { parseGoalInput } from "@/lib/goals";
import { useLatestMeasurements, useLogMeasurement } from "@/lib/measurements";
import { inRange } from "@/lib/metrics";
import { useProfile } from "@/lib/profile";
import { ageFrom } from "@/lib/strength";
import { parseDuration, toMetres, type UnitSystem } from "@/lib/units";

/** VO2 max against people the same age and sex, and ways to add it: typed in, or worked out from a run. */
export function Vo2Card() {
  const profile = useProfile().data;
  const latest = useLatestMeasurements();
  const [adding, setAdding] = useState<"value" | "run">();
  if (!profile || !latest.data) return null;
  const vo2 = latest.data.find((l) => l.metric === "vo2_max")?.value;
  const age = profile.birthDate ? ageFrom(profile.birthDate) : null;
  const sex = profile.sex;
  const form = adding ?? (vo2 === undefined ? "value" : undefined);
  const close = () => setAdding(undefined);

  return (
    <section aria-label="VO2 max" className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4 md:p-5">
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold">VO2 max</h2>
        <p className="text-sm text-muted">How much oxygen you can use at full effort. Higher is fitter.</p>
      </div>
      {vo2 !== undefined && (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <p className="font-mono text-3xl font-medium tracking-tight">{Number(vo2.toFixed(1))}</p>
            <p className="text-xs text-muted">mL/kg/min</p>
          </div>
          {sex && age !== null ? (
            <div>
              <p className="font-mono text-3xl font-medium tracking-tight">{fitnessAge(vo2, sex)}</p>
              <p className="text-xs text-muted">The age it&apos;s typical of. You&apos;re {age}.</p>
            </div>
          ) : (
            <p className="self-center text-sm text-muted">
              Add your sex and date of birth on your{" "}
              <Link href="/profile" className="font-medium text-accent">
                Profile
              </Link>{" "}
              to compare.
            </p>
          )}
          {sex && age !== null && <Percentile value={vo2Percentile(vo2, sex, age)} who={`${sex === "male" ? "men" : "women"} your age`} />}
        </div>
      )}
      {form === "value" && <ValueForm unit={profile.unitSystem} onDone={close} closable={vo2 !== undefined} />}
      {form === "run" && <RunEstimate unit={profile.unitSystem} onDone={close} closable={vo2 !== undefined} />}
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {form !== "value" && (
          <button type="button" onClick={() => setAdding("value")} className="text-sm font-semibold text-accent">
            Enter a value
          </button>
        )}
        {form !== "run" && (
          <button type="button" onClick={() => setAdding("run")} className="text-sm font-semibold text-accent">
            Work it out from a run
          </button>
        )}
      </div>
    </section>
  );
}

function Percentile({ value, who }: { value: number; who: string }) {
  return (
    <div className="col-span-2 flex flex-col gap-1.5">
      <div className="relative h-2 rounded-full bg-raised" aria-hidden="true">
        <span className="absolute inset-y-0 left-0 rounded-full bg-accent" style={{ width: `${value}%` }} />
      </div>
      <p className="text-sm">
        Higher than {value}% of {who}
      </p>
    </div>
  );
}

type FormProps = { unit: UnitSystem; closable: boolean; onDone: () => void };

function ValueForm({ unit, closable, onDone }: FormProps) {
  const log = useLogMeasurement();
  const [text, setText] = useState("");
  const value = parseGoalInput({ kind: "measurement", metric: "vo2_max" }, text, unit);
  const usable = value !== undefined && inRange("vo2_max", value);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (usable) log.mutate({ metric: "vo2_max", value }, { onSuccess: onDone });
      }}
      className="flex flex-col gap-3"
    >
      <p className="text-sm text-muted">Use the number from your fitness tracker or a lab test.</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Field label="VO2 max (mL/kg/min)">
          <Input inputMode="decimal" value={text} placeholder="45" onChange={(e) => setText(e.target.value)} />
        </Field>
      </div>
      {text.trim() && !usable && <p className="text-sm text-muted">Enter a number from 10 to 100.</p>}
      <ErrorText>{log.isError && "Could not save. Try again."}</ErrorText>
      <div className="flex gap-2">
        <Button type="submit" disabled={!usable || log.isPending}>
          Save
        </Button>
        {closable && (
          <Button type="button" variant="secondary" onClick={onDone}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

const RACES = [
  { label: "5K", m: 5000 },
  { label: "10K", m: 10_000 },
  { label: "Half marathon", m: 21_097.5 },
  { label: "Marathon", m: 42_195 },
] as const;

function RunEstimate({ unit, closable, onDone }: FormProps) {
  const log = useLogMeasurement();
  const [race, setRace] = useState("5000");
  const [distance, setDistance] = useState("");
  const [time, setTime] = useState("");
  const metres = race === "other" ? toMetres(Number(distance) || 0, unit) : Number(race);
  const seconds = parseDuration(time);
  const vo2 = seconds ? vo2FromRun(metres, seconds) : null;
  const usable = vo2 !== null && vo2 >= 10 && vo2 <= 100;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (usable) log.mutate({ metric: "vo2_max", value: vo2 }, { onSuccess: onDone });
      }}
      className="flex flex-col gap-3"
    >
      <p className="text-sm text-muted">Use a recent race, or a run you gave everything.</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Field label="Distance">
          <Select value={race} onChange={(e) => setRace(e.target.value)}>
            {RACES.map((r) => (
              <option key={r.m} value={r.m}>
                {r.label}
              </option>
            ))}
            <option value="other">Other</option>
          </Select>
        </Field>
        {race === "other" && (
          <Field label={unit === "imperial" ? "Miles" : "Kilometres"}>
            <Input inputMode="decimal" value={distance} onChange={(e) => setDistance(e.target.value)} />
          </Field>
        )}
        <Field label="Time">
          <Input value={time} placeholder="25:30" onChange={(e) => setTime(e.target.value)} />
        </Field>
      </div>
      <p className="font-mono text-sm" role="status">
        {usable ? `About ${vo2} mL/kg/min` : seconds ? <span className="text-muted">Check the distance and time.</span> : ""}
      </p>
      <ErrorText>{log.isError && "Could not save. Try again."}</ErrorText>
      <div className="flex gap-2">
        <Button type="submit" disabled={!usable || log.isPending}>
          Save as VO2 max
        </Button>
        {closable && (
          <Button type="button" variant="secondary" onClick={onDone}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
