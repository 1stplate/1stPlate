"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AmountForm } from "@/components/food-diary";
import { FoodForm } from "@/components/food-form";
import { Button, Field, Select } from "@/components/ui";
import { type Food, FOODS_PATH, formatGrams, formatKcal, mealNow, servingLabel, useMeals } from "@/lib/food";
import { macroLabels } from "@/lib/nutrition";
import { useProfile } from "@/lib/profile";
import { dayKey } from "@/lib/schedule";

const ROWS = [
  ["proteinKg", macroLabels.protein],
  ["carbsKg", macroLabels.carbs],
  ["fatKg", macroLabels.fat],
  ["fiberKg", "Fiber"],
  ["sugarKg", "Sugar"],
  ["saturatedFatKg", "Saturated fat"],
  ["sodiumKg", "Sodium"],
] as const;

/** One food to read: what's in it by serving and by weight. It can be logged, and changed if it's the person's own. */
export function FoodPage({ food }: { food: Food }) {
  const router = useRouter();
  const [mode, setMode] = useState<"read" | "log" | "edit" | "copy">("read");
  const [added, setAdded] = useState(false);

  if (mode === "edit")
    return (
      <FoodForm
        food={food}
        onSaved={() => setMode("read")}
        onDeleted={() => {
          setMode("read");
          router.push(FOODS_PATH);
        }}
        onBack={() => setMode("read")}
      />
    );

  if (mode === "copy")
    return (
      <FoodForm
        food={food}
        copy
        onSaved={(made) => {
          setMode("read");
          router.push(`${FOODS_PATH}/${made.id}`);
        }}
        onBack={() => setMode("read")}
      />
    );

  const [first, ...others] = food.servings;
  // Without a known weight, the one serving stands in as 100 g.
  const columns = [...(first ? [{ label: servingLabel(first, food.massUnknown), kg: first.massKg }] : []), ...(food.massUnknown ? [] : [{ label: "100 g", kg: 0.1 }])];
  const amount = (key: (typeof ROWS)[number][0], kg: number) => {
    const per100 = food[key];
    if (per100 === null) return "–";
    const total = (per100 * kg) / 0.1;
    return key === "sodiumKg" ? `${Math.round(total * 1e6)} mg` : `${formatGrams(total)} g`;
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">{food.name}</h1>
        <p className="text-sm text-muted">{[food.brand, food.custom ? "My food" : "Built-in food"].filter(Boolean).join(" · ")}</p>
      </div>
      {mode === "log" ? (
        <LogFood
          food={food}
          onAdded={() => {
            setAdded(true);
            setMode("read");
          }}
          onEdit={() => setMode("edit")}
          onBack={() => setMode("read")}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            onClick={() => {
              setAdded(false);
              setMode("log");
            }}
          >
            Log
          </Button>
          <Button type="button" variant="secondary" onClick={() => setMode(food.custom ? "edit" : "copy")}>
            {food.custom ? "Edit" : "Make my own copy"}
          </Button>
          {added && (
            <span role="status" className="text-sm text-muted">
              Added to today.
            </span>
          )}
        </div>
      )}

      <section aria-label="Nutrition facts" className="overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-muted">
              <th className="px-4 py-3 text-left font-medium">Per</th>
              {columns.map((c) => (
                <th key={c.label} className="px-4 py-3 text-right font-medium">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            <tr className="font-medium">
              <th className="px-4 py-3 text-left font-medium">Calories</th>
              {columns.map((c) => (
                <td key={c.label} className="px-4 py-3 text-right font-mono">
                  {formatKcal((food.energyKcal * c.kg) / 0.1)}
                </td>
              ))}
            </tr>
            {ROWS.map(([key, label]) => (
              <tr key={key}>
                <th className="px-4 py-3 text-left font-normal text-muted">{label}</th>
                {columns.map((c) => (
                  <td key={c.label} className="px-4 py-3 text-right font-mono">
                    {amount(key, c.kg)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {others.length > 0 && <p className="text-sm text-muted">Other servings: {others.map((s) => servingLabel(s)).join(", ")}</p>}
      {food.barcodes.length > 0 && food.custom && <p className="text-sm text-muted">Barcode: {food.barcodes.join(", ")}</p>}
    </div>
  );
}

/** Log this food to one of today's meals. */
function LogFood({ food, onAdded, onEdit, onBack }: { food: Food; onAdded: () => void; onEdit: () => void; onBack: () => void }) {
  const meals = useMeals().data;
  const profile = useProfile().data;
  const [picked, setPicked] = useState<string>();
  if (!meals || !profile) return <p className="text-sm text-muted">Loading…</p>;
  const mealId = picked ?? mealNow(meals, profile.timezone)?.id;
  if (!mealId) return null;
  return (
    <section aria-label="Log food" className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 md:p-5">
      <Field label="Meal">
        <Select value={mealId} onChange={(e) => setPicked(e.target.value)}>
          {meals.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </Select>
      </Field>
      <AmountForm food={food} mealId={mealId} day={dayKey(new Date(), profile.timezone)} unit={profile.unitSystem} onAdded={onAdded} onEdit={onEdit} onBack={onBack} />
    </section>
  );
}
