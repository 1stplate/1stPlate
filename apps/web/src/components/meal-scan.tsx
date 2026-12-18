"use client";

import { useState } from "react";
import { PhotoButton, ScanOptIn } from "@/components/label-scan";
import { Button, ErrorText, Input, Select, selectAll } from "@/components/ui";
import { formatKcal, useLogFood } from "@/lib/food";
import type { LabelDraft } from "@/lib/label";
import { type MealItem, useReadMeal, useScanStatus } from "@/lib/scan";
import type { UnitSystem } from "@/lib/units";

const OZ_KG = 0.028349523125;

/** `amount` is in g or oz, or a count of servings when the chosen food's weight isn't known. */
type Row = { name: string; foodId: string; amount: string; on: boolean; massKg: number; matches: MealItem["matches"] };

/** Log a meal from a photo: the model lists what it sees, the person checks each food and weight, then adds them. */
export function MealScan({
  mealId,
  day,
  unit,
  onAdded,
  onLabel,
  onBack,
}: {
  mealId: string;
  day: string;
  unit: UnitSystem;
  onAdded: (names: string) => void;
  /** Save the label read from the photo as a new food. */
  onLabel: (draft: LabelDraft) => void;
  onBack: () => void;
}) {
  const status = useScanStatus();
  const read = useReadMeal();
  const log = useLogFood();
  const [rows, setRows] = useState<Row[]>();
  const [label, setLabel] = useState<LabelDraft | null>(null);
  const [problem, setProblem] = useState<string>();
  const oz = unit === "imperial";
  const toAmount = (kg: number) => String(oz ? Math.round((kg / OZ_KG) * 10) / 10 : Math.round(kg * 1000));
  const toKg = (text: string) => (Number(text) || 0) * (oz ? OZ_KG : 0.001);

  function photo(file: File) {
    setRows(undefined);
    setLabel(null);
    read.mutate(file, {
      onSuccess: ({ items, label }) => {
        setLabel(label);
        setRows(
          items.map((item) => ({
            name: item.name,
            matches: item.matches,
            foodId: item.matches[0]?.id ?? "",
            massKg: item.massKg,
            amount: item.matches[0]?.massUnknown ? "1" : toAmount(item.massKg),
            // With a label to go on, a search match is the weaker guess: left for the person to tick.
            on: item.matches.length > 0 && !label,
          })),
        );
      },
    });
  }

  const set = (i: number, change: Partial<Row>) => setRows((rows) => rows?.map((r, j) => (j === i ? { ...r, ...change } : r)));
  const chosen = (rows ?? []).filter((r) => r.on && r.foodId && Number(r.amount) > 0);
  const foodOf = (r: Row) => r.matches.find((f) => f.id === r.foodId);
  /** The amount as kg, or as the stand-in kg of that many servings. */
  const kgOf = (r: Row) => (foodOf(r)?.massUnknown ? (Number(r.amount) || 0) * 0.1 : toKg(r.amount));
  const kcalOf = (r: Row) => {
    const food = foodOf(r);
    return food ? (food.energyKcal * kgOf(r)) / 0.1 : 0;
  };

  const unitOf = (r: Row) => {
    const food = foodOf(r);
    return food?.massUnknown ? food.servings[0]!.name : oz ? "oz" : "g";
  };

  async function add() {
    setProblem(undefined);
    const names: string[] = [];
    for (const r of chosen) {
      try {
        const food = foodOf(r)!;
        const amount = food.massUnknown ? { servingId: food.servings[0]!.id, quantity: Number(r.amount) } : { massKg: toKg(r.amount) };
        await log.mutateAsync({ mealId, day, foodId: r.foodId, ...amount });
        names.push(food.name);
      } catch {
        setProblem(names.length ? `Added ${names.join(", ")}, then something went wrong. Try the rest again.` : "Could not add these. Try again.");
        setRows((rows) => rows?.map((row) => (names.length && chosen.slice(0, names.length).includes(row) ? { ...row, on: false } : row)));
        return;
      }
    }
    onAdded(names.join(", "));
  }

  const back = (
    <Button type="button" variant="secondary" onClick={onBack}>
      Back
    </Button>
  );

  if (status.data && !status.data.enabled) {
    return (
      <div className="flex flex-col gap-3">
        <p className="font-medium">Log from a photo</p>
        <ScanOptIn what="Take a photo of your meal to log it." />
        <div>{back}</div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="font-medium">Log from a photo</p>
      <PhotoButton label={rows ? "Retake photo" : "Take a photo"} busy={read.isPending ? "Reading your meal…" : undefined} onPhoto={photo} />
      <ErrorText>{read.error?.message}</ErrorText>

      {label && (
        <div className="flex flex-col gap-2 rounded-md border border-line p-3 text-sm">
          <p>
            <span className="font-medium">Nutrition label found</span>
            <span className="text-muted">
              {" · "}
              {[label.name, label.serving.name, label.perServing.energyKcal !== null && `${formatKcal(label.perServing.energyKcal)} kcal`].filter(Boolean).join(" · ")}
            </span>
          </p>
          <div>
            <Button type="button" onClick={() => onLabel(label)}>
              Save as a new food
            </Button>
          </div>
        </div>
      )}

      {rows && rows.length > 0 && (
        <>
          <p className="text-sm text-muted">{label ? "Or pick from foods already in 1stPlate. " : ""}Weights are guesses. Check each food and amount before adding.</p>
          <ul className="flex flex-col divide-y divide-line">
            {rows.map((r, i) => (
              <li key={i} className="flex flex-col gap-2 py-3">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input type="checkbox" checked={r.on} disabled={r.matches.length === 0} onChange={(e) => set(i, { on: e.target.checked })} />
                  {r.name}
                  {r.on && r.foodId && <span className="ml-auto font-mono text-xs text-muted">{formatKcal(kcalOf(r))} kcal</span>}
                </label>
                {r.matches.length === 0 ? (
                  <p className="text-sm text-muted">No match found. Search for it instead.</p>
                ) : (
                  <div className="flex gap-2">
                    <Select aria-label={`Food for ${r.name}`} value={r.foodId} disabled={!r.on} onChange={(e) => {
                        const next = r.matches.find((f) => f.id === e.target.value);
                        const was = foodOf(r)?.massUnknown ?? false;
                        set(i, { foodId: e.target.value, ...(next && next.massUnknown !== was && { amount: next.massUnknown ? "1" : toAmount(r.massKg) }) });
                      }} className="min-w-0 flex-1">
                      {r.matches.map((f) => (
                        <option key={f.id} value={f.id}>
                          {[f.name, f.brand].filter(Boolean).join(" · ")}
                        </option>
                      ))}
                    </Select>
                    <Input
                      aria-label={`Amount of ${r.name} (${unitOf(r)})`}
                      inputMode="decimal"
                      value={r.amount}
                      disabled={!r.on}
                      onFocus={selectAll}
                      onChange={(e) => set(i, { amount: e.target.value })}
                      className="w-20!"
                    />
                    <span className="self-center text-sm text-muted">{unitOf(r)}</span>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {rows && rows.length > 0 && (
          <Button type="button" disabled={log.isPending || chosen.length === 0} onClick={add}>
            {chosen.length === 1 ? "Add 1 food" : `Add ${chosen.length} foods`}
            {chosen.length > 0 && ` · ${formatKcal(chosen.reduce((t, r) => t + kcalOf(r), 0))} kcal`}
          </Button>
        )}
        {back}
      </div>
      <ErrorText>{problem}</ErrorText>
    </div>
  );
}
