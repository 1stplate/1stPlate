"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ActionBar } from "@/components/action-bar";
import { ClosedNotes } from "@/components/closed-notes";
import { Icon } from "@/components/icons";
import { Button, ErrorText, Field, Input, Select, selectAll, Textarea } from "@/components/ui";
import {
  BLOOD_GROUPS,
  type BloodGroup,
  displayUnit,
  type Flag,
  flagOf,
  formatBlood,
  formatRange,
  PANELS,
  metricOf,
  toStored,
} from "@/lib/blood";
import {
  type BloodDraw,
  type BloodMarker,
  flagLabels,
  flagStyles,
  useBloodDraws,
  useBloodMarkers,
  useBloodMutations,
} from "@/lib/blood-data";
import { formatDay } from "@/lib/goals";
import { useUnitSystem } from "@/lib/profile";
import type { UnitSystem } from "@/lib/units";

export function FlagChip({ flag }: { flag: Flag | null }) {
  if (!flag) return null;
  return <span className={`rounded border px-1.5 py-0.5 text-[0.6875rem] font-semibold ${flagStyles[flag]}`}>{flagLabels[flag]}</span>;
}

/** "2 out of range", or "All in range". */
export function outOfRange(draw: BloodDraw) {
  const n = draw.results.filter((r) => r.flag === "low" || r.flag === "high").length;
  return n === 0 ? "All in range" : `${n} out of range`;
}

/** Readiness page link to blood work, with the latest test. */
export function BloodWorkLink() {
  const draws = useBloodDraws();
  const latest = draws.data?.[0];
  return (
    <Link href="/readiness/blood" className="flex items-center gap-3 rounded-xl border border-line bg-surface p-4 hover:bg-raised">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-semibold">Blood work</span>
        <span className="truncate font-mono text-xs text-muted">
          {latest ? `${formatDay(latest.day)} · ${outOfRange(latest)}` : "Log lab results and follow each marker."}
        </span>
      </span>
      <Icon name="chevron" size={16} className="text-muted" />
    </Link>
  );
}

type Row = { key: string; metric: string; value: string; unit: string; low: string; high: string; ranged: boolean };

const NEW_MARKER = "__new";
const today = () => new Date().toLocaleDateString("en-CA");
const num = (t: string) => (t.trim() === "" ? null : Number(t));

function rowFor(marker: BloodMarker | undefined, system: UnitSystem, metric = ""): Row {
  return { key: crypto.randomUUID(), metric, value: "", unit: marker ? displayUnit(marker, system).name : "", low: "", high: "", ranged: false };
}

/** Add a blood test (no `draw`) or change one. */
export function BloodDrawForm({ draw }: { draw?: BloodDraw }) {
  // The page stays mounted in the background, so a saved form is replaced with a clean one.
  const [round, setRound] = useState(0);
  return <DrawForm key={round} draw={draw} onSaved={() => setRound(round + 1)} />;
}

function DrawForm({ draw, onSaved }: { draw?: BloodDraw; onSaved: () => void }) {
  const router = useRouter();
  const system = useUnitSystem() ?? "metric";
  const markers = useBloodMarkers();
  const { save, remove } = useBloodMutations();
  const [day, setDay] = useState(draw?.day ?? today());
  const [lab, setLab] = useState(draw?.lab ?? "");
  const [notes, setNotes] = useState(draw?.notes ?? "");
  const [rows, setRows] = useState<Row[]>(
    () =>
      draw?.results.map((r) => ({
        key: r.id,
        metric: r.metric,
        value: String(r.entered.value),
        unit: r.entered.unit,
        // The lab range was stored converted; show it in the entered unit.
        low: "",
        high: "",
        ranged: r.labRange !== null,
      })) ?? [],
  );
  const [addingMarkerFor, setAddingMarkerFor] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [problem, setProblem] = useState<string>();

  const list = markers.data ?? [];
  const byMetric = new Map(list.map((m) => [m.metric, m]));
  const [rangesFilled, setRangesFilled] = useState(false);
  // Fill lab ranges in the entered unit once markers are known.
  if (draw && !rangesFilled && markers.data) {
    setRangesFilled(true);
    setRows((rs) =>
      rs.map((row) => {
        const result = draw.results.find((r) => r.id === row.key);
        const unit = byMetric.get(row.metric)?.units.find((x) => x.name === row.unit);
        if (!result?.labRange || !unit) return row;
        const back = (v: number | null) => (v === null ? "" : String(Number(((v - (unit.offset ?? 0)) / unit.factor).toPrecision(4))));
        return { ...row, low: back(result.labRange[0]), high: back(result.labRange[1]) };
      }),
    );
  }

  const set = (key: string, change: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...change } : r)));
  const used = new Set(rows.map((r) => r.metric));

  function addPanel(keys: string[]) {
    setRows((rs) => [
      ...rs.filter((r) => r.metric || r.value),
      ...keys.filter((m) => !used.has(m)).map((m) => rowFor(byMetric.get(m), system, m)),
    ]);
  }

  function choose(row: Row, metric: string) {
    if (metric === NEW_MARKER) return setAddingMarkerFor(row.key);
    const marker = byMetric.get(metric);
    set(row.key, { metric, unit: marker ? displayUnit(marker, system).name : "" });
  }

  function submit() {
    const filled = rows.filter((r) => r.metric || r.value.trim());
    if (filled.length === 0) return setProblem("Add at least one result.");
    const results = [];
    for (const r of filled) {
      const name = byMetric.get(r.metric)?.label ?? "a result";
      if (!r.metric) return setProblem("Choose a marker for each result.");
      const value = num(r.value);
      if (value === null || !Number.isFinite(value) || value < 0) return setProblem(`Enter a value for ${name}.`);
      const [low, high] = r.ranged ? [num(r.low), num(r.high)] : [null, null];
      if ([low, high].some((v) => v !== null && (!Number.isFinite(v) || v < 0))) return setProblem(`Check the range for ${name}.`);
      if (low !== null && high !== null && low > high) return setProblem(`The range for ${name} is the wrong way round.`);
      results.push({ metric: r.metric, value, unit: r.unit, low, high });
    }
    setProblem(undefined);
    save.mutate(
      { id: draw?.id ?? crypto.randomUUID(), isNew: !draw, day, lab: lab.trim() || null, notes: notes.trim() || null, results },
      {
        onSuccess: () => {
          if (!draw) onSaved();
          router.push("/readiness/blood");
        },
        onError: () => setProblem("Could not save. Check the values and try again."),
      },
    );
  }

  const groups = Object.keys(BLOOD_GROUPS) as BloodGroup[];

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Date">
          <Input type="date" value={day} max={today()} onChange={(e) => setDay(e.target.value)} required />
        </Field>
        <Field label="Lab (optional)">
          <Input value={lab} maxLength={120} placeholder="Quest, LabCorp…" onChange={(e) => setLab(e.target.value)} />
        </Field>
      </div>
      <ClosedNotes filled={!!notes}>
        <Field label="Notes">
          <Textarea value={notes} maxLength={2000} rows={2} placeholder="Fasted, time of day…" onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </ClosedNotes>

      <section className="flex flex-col gap-3">
        <h2 className="label">Results</h2>
        <div className="flex flex-wrap gap-2">
          {PANELS.map((p) => (
            <Button key={p.label} type="button" variant="secondary" onClick={() => addPanel(p.markers.map(metricOf))}>
              + {p.label}
            </Button>
          ))}
        </div>
        {markers.isError && <ErrorText>Could not load the markers. Reload to try again.</ErrorText>}
        <ul className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface">
          {rows.length === 0 && <li className="p-4 text-sm text-muted">No results yet. Add a panel or a single result.</li>}
          {rows.map((r) => {
            const marker = byMetric.get(r.metric);
            const unit = marker?.units.find((x) => x.name === r.unit);
            const value = num(r.value);
            const conv = (t: string) => (num(t) === null || !unit ? null : toStored(num(t)!, unit));
            const lab = r.ranged ? ([conv(r.low), conv(r.high)] as const) : null;
            const range = lab && (lab[0] !== null || lab[1] !== null) ? lab : (marker?.range ?? [null, null]);
            const flag = marker && unit && value !== null && Number.isFinite(value) ? flagOf(toStored(value, unit), range) : null;
            const usual = marker && unit && !r.ranged ? formatRange(marker.range, unit) : null;
            return (
              <li key={r.key} className="flex flex-col gap-2 p-3">
                <div className="flex items-center gap-2">
                  <Select
                    aria-label="Marker"
                    value={r.metric}
                    onChange={(e) => choose(r, e.target.value)}
                    className="min-w-0 flex-1"
                  >
                    <option value="" disabled>
                      Choose a marker
                    </option>
                    {groups.map((g) => {
                      const inGroup = list.filter((m) => m.group === g && (m.metric === r.metric || !used.has(m.metric)));
                      if (inGroup.length === 0) return null;
                      return (
                        <optgroup key={g} label={BLOOD_GROUPS[g]}>
                          {inGroup.map((m) => (
                            <option key={m.metric} value={m.metric}>
                              {m.label}
                            </option>
                          ))}
                        </optgroup>
                      );
                    })}
                    <option value={NEW_MARKER}>New marker…</option>
                  </Select>
                  <button
                    type="button"
                    aria-label={`Remove ${marker?.label ?? "result"}`}
                    className="rounded-md px-2 py-1 text-sm text-danger hover:bg-danger-soft"
                    onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                  >
                    ×
                  </button>
                </div>
                {addingMarkerFor === r.key && (
                  <NewMarker
                    onDone={(m) => {
                      setAddingMarkerFor(null);
                      if (m) set(r.key, { metric: m.metric, unit: m.unit });
                    }}
                  />
                )}
                {marker && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      aria-label={`${marker.label} value`}
                      inputMode="decimal"
                      value={r.value}
                      onFocus={selectAll}
                      onChange={(e) => set(r.key, { value: e.target.value })}
                      className="w-24!"
                    />
                    {marker.units.length > 1 ? (
                      <Select aria-label={`${marker.label} unit`} value={r.unit} onChange={(e) => set(r.key, { unit: e.target.value })} className="w-auto!">
                        {marker.units.map((x) => (
                          <option key={x.name} value={x.name}>
                            {x.name}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <span className="text-sm text-muted">{marker.unit}</span>
                    )}
                    <FlagChip flag={flag} />
                    {usual && <span className="text-xs text-muted">Usual {usual}</span>}
                    {!r.ranged && (
                      <button type="button" className="ml-auto text-xs font-semibold text-accent" onClick={() => set(r.key, { ranged: true })}>
                        + Lab range
                      </button>
                    )}
                  </div>
                )}
                {marker && r.ranged && (
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-muted">Lab range</span>
                    <Input aria-label={`${marker.label} range low`} inputMode="decimal" placeholder="Low" value={r.low} onChange={(e) => set(r.key, { low: e.target.value })} className="w-20!" />
                    <span className="text-muted">to</span>
                    <Input aria-label={`${marker.label} range high`} inputMode="decimal" placeholder="High" value={r.high} onChange={(e) => set(r.key, { high: e.target.value })} className="w-20!" />
                    <button type="button" className="text-xs text-muted hover:text-foreground" onClick={() => set(r.key, { ranged: false, low: "", high: "" })}>
                      Remove
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <div>
          <Button type="button" variant="secondary" onClick={() => setRows((rs) => [...rs, rowFor(undefined, system)])}>
            + Add result
          </Button>
        </div>
        <p className="text-xs text-muted">Flags use the lab&apos;s range when you enter it, otherwise a general adult range. They aren&apos;t medical advice.</p>
      </section>

      <ErrorText>{problem}</ErrorText>
      <ActionBar>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? "Saving…" : draw ? "Save changes" : "Save blood test"}
        </Button>
        {draw &&
          (confirming ? (
            <span className="ml-auto flex items-center gap-2">
              <Button type="button" variant="danger" disabled={remove.isPending} onClick={() => remove.mutate(draw.id, { onSuccess: () => router.push("/readiness/blood") })}>
                Delete
              </Button>
              <Button type="button" variant="secondary" onClick={() => setConfirming(false)}>
                Keep
              </Button>
            </span>
          ) : (
            <button type="button" className="ml-auto text-sm font-medium text-danger" onClick={() => setConfirming(true)}>
              Delete blood test
            </button>
          ))}
      </ActionBar>
    </form>
  );
}

/** A small form for a marker that isn't built in. */
function NewMarker({ onDone }: { onDone: (marker: BloodMarker | null) => void }) {
  const { addMarker } = useBloodMutations();
  const [name, setName] = useState("");
  const [unit, setUnit] = useState("");
  const [low, setLow] = useState("");
  const [high, setHigh] = useState("");
  const [problem, setProblem] = useState<string>();

  function create() {
    if (!name.trim() || !unit.trim()) return setProblem("Enter a name and a unit.");
    const [l, h] = [num(low), num(high)];
    if ([l, h].some((v) => v !== null && (!Number.isFinite(v) || v < 0)) || (l !== null && h !== null && l > h)) return setProblem("Check the range.");
    addMarker.mutate(
      { id: crypto.randomUUID(), name: name.trim(), unit: unit.trim(), low: l, high: h },
      { onSuccess: onDone, onError: () => setProblem("Could not add the marker. Try again.") },
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line p-3">
      <p className="text-sm font-medium">New marker</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name">
          <Input value={name} maxLength={80} placeholder="Homocysteine" autoFocus onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Unit">
          <Input value={unit} maxLength={30} placeholder="µmol/L" onChange={(e) => setUnit(e.target.value)} />
        </Field>
        <Field label="Normal from (optional)">
          <Input inputMode="decimal" value={low} onChange={(e) => setLow(e.target.value)} />
        </Field>
        <Field label="Normal to (optional)">
          <Input inputMode="decimal" value={high} onChange={(e) => setHigh(e.target.value)} />
        </Field>
      </div>
      <ErrorText>{problem}</ErrorText>
      <div className="flex gap-2">
        <Button type="button" disabled={addMarker.isPending} onClick={create}>
          Add marker
        </Button>
        <Button type="button" variant="secondary" onClick={() => onDone(null)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

/** A result as shown to this person: "130 mg/dL". */
export function shownValue(marker: BloodMarker | undefined, stored: number, storedUnit: string, system: UnitSystem) {
  if (!marker) return `${stored} ${storedUnit}`;
  return formatBlood(stored, displayUnit(marker, system));
}
