"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button, DetailList, ErrorText, Field, Input, SectionHeading } from "@/components/ui";
import { api, ok } from "@/lib/api";
import { KCAL_PER_G, LIMITS, type Macro, MACROS, macroLabels, resolveTarget } from "@/lib/nutrition";
import { formatWater, toLitres, type UnitSystem, waterUnit } from "@/lib/units";
import { type NutritionTarget, targetKey } from "@/lib/water";

type Mode = NutritionTarget["mode"];
const modeLabels: Record<Mode, string> = { grams: "Grams", split: "Calories and %" };

const fmt = (n: number) => Math.round(n).toLocaleString();

/** Daily calorie, macro and water targets: shown as values, changed through Edit. */
export function TargetsSection({ target, unit }: { target: NutritionTarget; unit: UnitSystem }) {
  const [editing, setEditing] = useState(false);
  const resolved = resolveTarget(target);
  const empty = resolved.kcal === null && MACROS.every((m) => resolved.grams[m] === null) && target.waterL === null;

  return (
    <section className="flex flex-col gap-4">
      <SectionHeading
        title="Daily targets"
        description={editing ? undefined : "Food logging comes next. Targets are ready for it."}
        onEdit={editing ? undefined : () => setEditing(true)}
      />
      {editing ? (
        <TargetsForm target={target} unit={unit} onClose={() => setEditing(false)} />
      ) : empty ? (
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="rounded-xl border border-dashed border-line bg-surface px-4 py-5 text-left text-sm hover:bg-raised"
        >
          <span className="font-medium text-accent">Set your targets →</span>
          <span className="mt-1 block text-muted">Calories, protein, carbs, fat and water.</span>
        </button>
      ) : (
        <DetailList
          items={[
            { label: "Calories", value: resolved.kcal === null ? null : `${fmt(resolved.kcal)} kcal` },
            ...MACROS.map((m) => {
              const g = resolved.grams[m];
              return {
                label: macroLabels[m],
                value: g === null ? null : `${fmt(g)} g`,
                note: g !== null && resolved.kcal ? `${Math.round(((g * KCAL_PER_G[m]) / resolved.kcal) * 100)}% of calories` : undefined,
              };
            }),
            { label: "Water", value: target.waterL === null ? null : `${formatWater(target.waterL, unit)} ${waterUnit(unit)}` },
          ]}
        />
      )}
    </section>
  );
}

/** A number field's text as a number: null when empty, NaN when it doesn't parse. */
const num = (text: string) => (text.trim() ? Number(text) : null);
const asText = (n: number | null, digits = 0) => (n === null ? "" : String(Number(n.toFixed(digits))));

function TargetsForm({ target, unit, onClose }: { target: NutritionTarget; unit: UnitSystem; onClose: () => void }) {
  const queryClient = useQueryClient();
  const resolved = resolveTarget(target);
  const [mode, setMode] = useState<Mode>(target.mode);
  // Both modes start filled from the saved target, so switching shows the same plan the other way.
  const [grams, setGrams] = useState<Record<Macro, string>>({
    protein: asText(resolved.grams.protein),
    carbs: asText(resolved.grams.carbs),
    fat: asText(resolved.grams.fat),
  });
  const [kcal, setKcal] = useState(asText(resolved.kcal));
  const [shares, setShares] = useState<Record<Macro, string>>(() => {
    const share = (m: Macro) =>
      target.mode === "split"
        ? target[`${m}Share`]
        : resolved.kcal && resolved.grams[m] !== null
          ? (resolved.grams[m]! * KCAL_PER_G[m]) / resolved.kcal
          : null;
    return {
      protein: asText(share("protein") === null ? null : share("protein")! * 100),
      carbs: asText(share("carbs") === null ? null : share("carbs")! * 100),
      fat: asText(share("fat") === null ? null : share("fat")! * 100),
    };
  });
  const [water, setWater] = useState(target.waterL === null ? "" : formatWater(target.waterL, unit));
  const [problem, setProblem] = useState<string>();
  const save = useMutation({
    mutationFn: async (json: Parameters<typeof api.nutrition.target.$put>[0]["json"]) =>
      (await ok(api.nutrition.target.$put({ json }))).json(),
    onSuccess: (data) => {
      queryClient.setQueryData(targetKey, data);
      onClose();
    },
  });

  const shareTotal = MACROS.reduce((n, m) => n + (num(shares[m]) ?? 0), 0);
  const gramsKcal = MACROS.reduce((n, m) => n + (num(grams[m]) ?? 0) * KCAL_PER_G[m], 0);

  /** Switch how macros are entered, carrying over what's typed so far. */
  function switchMode(next: Mode) {
    if (next === mode) return;
    if (next === "split" && gramsKcal > 0) {
      setKcal(String(Math.round(gramsKcal)));
      const pct = (m: Macro) => Math.round((((num(grams[m]) ?? 0) * KCAL_PER_G[m]) / gramsKcal) * 100);
      // Fat takes what's left, so rounding never stops them adding up to 100.
      setShares({ protein: String(pct("protein")), carbs: String(pct("carbs")), fat: String(100 - pct("protein") - pct("carbs")) });
    }
    const k = num(kcal);
    if (next === "grams" && k && k > 0) {
      setGrams(
        Object.fromEntries(
          MACROS.map((m) => {
            const p = num(shares[m]);
            return [m, p === null ? "" : String(Math.round((k * p) / 100 / KCAL_PER_G[m]))];
          }),
        ) as Record<Macro, string>,
      );
    }
    setMode(next);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const w = num(water);
    const waterL = w === null ? null : toLitres(w, unit);
    if (waterL !== null && !(waterL >= LIMITS.waterL.min && waterL <= LIMITS.waterL.max)) {
      return setProblem("Water target doesn't look right.");
    }
    if (mode === "grams") {
      const kg: Partial<Record<Macro, number | null>> = {};
      for (const m of MACROS) {
        const g = num(grams[m]);
        if (g !== null && !(g >= 0 && g <= LIMITS.macroKg.max * 1000)) return setProblem(`${macroLabels[m]} doesn't look right.`);
        kg[m] = g === null ? null : g / 1000;
      }
      setProblem(undefined);
      return save.mutate({ mode, proteinKg: kg.protein!, carbsKg: kg.carbs!, fatKg: kg.fat!, waterL });
    }
    const k = num(kcal);
    if (k === null || !(k >= LIMITS.energyKcal.min && k <= LIMITS.energyKcal.max)) {
      return setProblem(`Calories should be between ${fmt(LIMITS.energyKcal.min)} and ${fmt(LIMITS.energyKcal.max)}.`);
    }
    const pct = MACROS.map((m) => num(shares[m]) ?? 0);
    if (pct.some((p) => !(p >= 0 && p <= 100)) || Math.abs(shareTotal - 100) > 0.5) {
      return setProblem("Protein, carbs and fat should add up to 100%.");
    }
    setProblem(undefined);
    save.mutate({ mode, energyKcal: k, proteinShare: pct[0] / 100, carbsShare: pct[1] / 100, fatShare: pct[2] / 100, waterL });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div role="radiogroup" aria-label="Set macros by" className="flex gap-1 self-start rounded-lg border border-line p-1">
        {(Object.keys(modeLabels) as Mode[]).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            onClick={() => switchMode(m)}
            className={`rounded-md px-3 py-1.5 text-sm font-medium ${mode === m ? "bg-accent-soft text-accent" : "text-muted hover:text-foreground"}`}
          >
            {modeLabels[m]}
          </button>
        ))}
      </div>

      {mode === "grams" ? (
        <>
          <div className="grid grid-cols-3 gap-3">
            {MACROS.map((m) => (
              <Field key={m} label={`${macroLabels[m]} (g)`}>
                <Input inputMode="numeric" value={grams[m]} onChange={(e) => setGrams({ ...grams, [m]: e.target.value })} />
              </Field>
            ))}
          </div>
          <p className="text-sm text-muted">{gramsKcal > 0 ? `${fmt(gramsKcal)} kcal a day` : "Calories are worked out from these."}</p>
        </>
      ) : (
        <>
          <Field label="Calories (kcal)">
            <Input inputMode="numeric" value={kcal} onChange={(e) => setKcal(e.target.value)} className="sm:max-w-40" />
          </Field>
          <div className="grid grid-cols-3 gap-3">
            {MACROS.map((m) => {
              const k = num(kcal);
              const p = num(shares[m]);
              return (
                <Field key={m} label={`${macroLabels[m]} (%)`}>
                  <Input inputMode="numeric" value={shares[m]} onChange={(e) => setShares({ ...shares, [m]: e.target.value })} />
                  <span className="text-xs font-normal text-muted">
                    {k && p !== null && k > 0 ? `${fmt((k * p) / 100 / KCAL_PER_G[m])} g` : " "}
                  </span>
                </Field>
              );
            })}
          </div>
          <p className={`text-sm ${Math.abs(shareTotal - 100) > 0.5 ? "text-danger" : "text-muted"}`}>
            Adds up to {fmt(shareTotal)}%
          </p>
        </>
      )}

      <Field label={`Water (${unit === "imperial" ? "fl oz" : "litres"})`}>
        <Input inputMode="decimal" value={water} placeholder="Optional" onChange={(e) => setWater(e.target.value)} className="sm:max-w-40" />
      </Field>

      <ErrorText>{problem || (save.isError && "Could not save. Try again.")}</ErrorText>
      <div className="flex items-center gap-2">
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save"}
        </Button>
        <Button type="button" variant="secondary" disabled={save.isPending} onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
