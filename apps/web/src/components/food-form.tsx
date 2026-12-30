"use client";

import { useState } from "react";
import { LabelScan } from "@/components/label-scan";
import { Button, ErrorText, Field, Input } from "@/components/ui";
import { type Food, useDeleteFood, useSaveFood } from "@/lib/food";
import type { LabelDraft } from "@/lib/label";
import { MACROS, macroLabels } from "@/lib/nutrition";

const num = (text: string) => (text.trim() === "" ? Number.NaN : Number(text));

/** Nutrients a label may leave out. */
const EXTRAS = [
  { key: "fiber", label: "Fiber (g)" },
  { key: "sugar", label: "Sugar (g)" },
  { key: "saturatedFat", label: "Sat. fat (g)" },
  { key: "sodium", label: "Sodium (mg)" },
] as const;

/** A number for a form field: up to one decimal, or empty. */
const field = (n: number | null) => (n === null ? "" : String(Math.round(n * 10) / 10));

/** A new custom food, entered the way a label shows it: per serving. Or read off a photo of the label. */
const blankFood = {
  name: "",
  brand: "",
  barcode: "",
  serving: "1 serving",
  grams: "",
  kcal: "",
  protein: "",
  carbs: "",
  fat: "",
  fiber: "",
  sugar: "",
  saturatedFat: "",
  sodium: "",
};

/** Form fields filled from a label read, keeping what the label didn't say. */
function fromDraft(d: LabelDraft, f: typeof blankFood): typeof blankFood {
  const g = (kg: number | null) => field(kg === null ? null : kg * 1000);
  const p = d.perServing;
  return {
    name: d.name ?? f.name,
    brand: d.brand ?? f.brand,
    barcode: f.barcode || d.barcode || "",
    serving: d.serving.name,
    grams: g(d.serving.massKg),
    kcal: field(p.energyKcal),
    protein: g(p.proteinKg),
    carbs: g(p.carbsKg),
    fat: g(p.fatKg),
    fiber: g(p.fiberKg),
    sugar: g(p.sugarKg),
    saturatedFat: g(p.saturatedFatKg),
    sodium: field(p.sodiumKg === null ? null : p.sodiumKg * 1e6),
  };
}

/** A saved food back into the form, per its first serving. */
function fromFood(food: Food): typeof blankFood {
  const s = food.servings[0];
  const kg = s?.massKg ?? 0.1;
  // Values are per 100 g; the form is per serving.
  const per = (v: number | null, unit = 1000) => field(v === null ? null : (v * kg * unit) / 0.1);
  return {
    name: food.name,
    brand: food.brand ?? "",
    barcode: food.barcodes[0] ?? "",
    serving: s?.name ?? "100 g",
    grams: food.massUnknown ? "" : field(kg * 1000),
    kcal: field((food.energyKcal * kg) / 0.1),
    protein: per(food.proteinKg),
    carbs: per(food.carbsKg),
    fat: per(food.fatKg),
    fiber: per(food.fiberKg),
    sugar: per(food.sugarKg),
    saturatedFat: per(food.saturatedFatKg),
    sodium: per(food.sodiumKg, 1e6),
  };
}

/** Longest serving name and heaviest serving a custom food can have; a few built-in ones go past. */
const MAX_NAME = 60;
const MAX_KG = 5;

/** A new food, or a change to one of the person's own (`food`). With `copy`, `food` only fills in a new one. */
export function FoodForm({
  barcode,
  draft,
  food: source,
  copy = false,
  onSaved,
  onDeleted,
  onBack,
}: {
  barcode?: string;
  draft?: LabelDraft;
  food?: Food;
  copy?: boolean;
  onSaved: (food: Food) => void;
  onDeleted?: () => void;
  onBack: () => void;
}) {
  const food = copy ? undefined : source;
  const save = useSaveFood();
  const remove = useDeleteFood();
  const [confirming, setConfirming] = useState(false);
  const [f, setF] = useState(() => {
    if (source) return fromFood(source);
    const start = { ...blankFood, barcode: barcode ?? "" };
    return draft ? fromDraft(draft, start) : start;
  });
  // Servings and barcodes past the first aren't in the form; an edit keeps them.
  const otherServings = source?.servings.slice(1).filter((s) => s.massKg > 0 && s.massKg <= MAX_KG).map(({ name, massKg }) => ({ name: name.slice(0, MAX_NAME).trim(), massKg })) ?? [];
  const otherBarcodes = source?.barcodes.slice(1) ?? [];
  const [problem, setProblem] = useState<string>();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  function fill(d: LabelDraft) {
    setF((f) => fromDraft(d, f));
    setProblem(undefined);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.name.trim()) return setProblem("Enter a name.");
    // No weight on the label: the serving stands in as 100 g, so the per-100 g values are per serving.
    const massUnknown = f.grams.trim() === "";
    const grams = massUnknown ? 100 : num(f.grams);
    if (!(grams > 0)) return setProblem("Enter the serving size, or leave it empty.");
    if (massUnknown && otherServings.length) return setProblem("This food has other servings, so it needs a serving size.");
    if (!(num(f.kcal) >= 0)) return setProblem("Enter the calories per serving.");
    /** Grams (or `unit` of a gram) per serving to kg per 100 g. */
    const per100 = (text: string, unit = 1) => (num(text) >= 0 ? (num(text) * unit) / grams / 10 : null);
    const code = f.barcode.replace(/\D/g, "");
    save.mutate(
      {
        body: {
          name: f.name.trim(),
          brand: f.brand.trim() || null,
          barcodes: [...(code.length >= 8 ? [code] : []), ...otherBarcodes],
          energyKcal: (num(f.kcal) / grams) * 100,
          proteinKg: per100(f.protein) ?? 0,
          carbsKg: per100(f.carbs) ?? 0,
          fatKg: per100(f.fat) ?? 0,
          fiberKg: per100(f.fiber),
          sugarKg: per100(f.sugar),
          saturatedFatKg: per100(f.saturatedFat),
          sodiumKg: per100(f.sodium, 0.001),
          servings: [{ name: f.serving.trim().slice(0, MAX_NAME).trim() || "1 serving", massKg: grams / 1000 }, ...otherServings],
          massUnknown,
        },
        id: food?.id,
      },
      {
        onSuccess: (food) => onSaved(food),
        onError: () => setProblem("Could not save. Check the values and try again."),
      },
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <p className="font-medium">{food ? "Edit food" : copy ? "Your own copy" : "New food"}</p>
      {draft ? <p className="text-sm text-muted">Read from the label. Check the values before saving.</p> : <LabelScan onRead={fill} />}
      {food && <p className="text-sm text-muted">Entries already logged keep their values.</p>}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Name">
          <Input autoFocus value={f.name} onChange={set("name")} />
        </Field>
        <Field label="Brand (optional)">
          <Input value={f.brand} onChange={set("brand")} />
        </Field>
        <Field label="Serving">
          <Input value={f.serving} onChange={set("serving")} />
        </Field>
        <Field label="Serving size (g or ml)">
          <Input inputMode="decimal" value={f.grams} onChange={set("grams")} placeholder="If on the label" />
        </Field>
      </div>
      <p className="text-sm text-muted">Per serving:</p>
      <div className="grid grid-cols-4 items-end gap-3">
        <Field label="Calories">
          <Input inputMode="decimal" value={f.kcal} onChange={set("kcal")} />
        </Field>
        {MACROS.map((m) => (
          <Field key={m} label={`${macroLabels[m]} (g)`}>
            <Input inputMode="decimal" value={f[m]} onChange={set(m)} />
          </Field>
        ))}
        {EXTRAS.map((x) => (
          <Field key={x.key} label={x.label}>
            <Input inputMode="decimal" value={f[x.key]} onChange={set(x.key)} placeholder="–" />
          </Field>
        ))}
      </div>
      <Field label="Barcode (optional)">
        <Input inputMode="numeric" value={f.barcode} onChange={set("barcode")} />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" disabled={save.isPending}>
          Save food
        </Button>
        <Button type="button" variant="secondary" onClick={onBack}>
          Back
        </Button>
        {food && onDeleted && (
          <Button
            type="button"
            variant="danger"
            disabled={remove.isPending}
            className="ml-auto"
            onClick={() => (confirming ? remove.mutate(food.id, { onSuccess: onDeleted }) : setConfirming(true))}
          >
            {confirming ? "Delete for good?" : "Delete food"}
          </Button>
        )}
      </div>
      <ErrorText>{problem || (remove.isError && "Could not delete. Try again.")}</ErrorText>
    </form>
  );
}
