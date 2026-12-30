"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ErrorText, Field, Input, Select, selectAll } from "@/components/ui";
import { entryAmount, formatGrams, mealNow, useLogFood, useMeals } from "@/lib/food";
import { useProfile } from "@/lib/profile";
import { type Recipe, RECIPES_PATH } from "@/lib/recipes";
import { dayKey } from "@/lib/schedule";
import { useWakeLock } from "@/lib/wake-lock";

const OZ_KG = 0.028349523125;

/** What's ticked and how many servings are being made, kept on this device until cooking is finished. */
type Progress = { servings: number; done: string[] };
const storageKey = (id: string) => `1stplate:cooking:${id}`;

function read(id: string): Progress | null {
  try {
    const p = JSON.parse(localStorage.getItem(storageKey(id)) ?? "null") as Progress | null;
    return p && Number.isInteger(p.servings) && p.servings > 0 && Array.isArray(p.done) ? p : null;
  } catch {
    return null;
  }
}

function useProgress(recipe: Recipe) {
  const fresh: Progress = { servings: recipe.servings, done: [] };
  const [progress, setProgress] = useState<Progress>(() => read(recipe.id) ?? fresh);
  const save = (next: Progress | null) => {
    setProgress(next ?? fresh);
    try {
      if (next) localStorage.setItem(storageKey(recipe.id), JSON.stringify(next));
      else localStorage.removeItem(storageKey(recipe.id));
    } catch {
      // Without storage the list still works until the page closes.
    }
  };
  return [progress, save] as const;
}

/** An ingredient's amount, scaled: "2 × cup · 240 g". */
function amountOf(i: Recipe["ingredients"][number], factor: number, imperial: boolean) {
  const massKg = i.massKg * factor;
  const mass = imperial ? `${Number((massKg / OZ_KG).toFixed(1))} oz` : `${formatGrams(massKg)} g`;
  if (!i.servingName || i.quantity === null) return mass;
  const count = entryAmount({ servingName: i.servingName, quantity: i.quantity * factor, massKg });
  return i.food.massUnknown ? count : `${count} · ${mass}`;
}

/** Cooking a recipe: its ingredients and steps as a checklist, then logging what was eaten. */
export function CookRecipe({ recipe }: { recipe: Recipe }) {
  const router = useRouter();
  const imperial = useProfile().data?.unitSystem === "imperial";
  const [progress, save] = useProgress(recipe);
  useWakeLock(true);

  const { servings, done } = progress;
  const factor = servings / recipe.servings;
  const toggle = (key: string) => save({ servings, done: done.includes(key) ? done.filter((k) => k !== key) : [...done, key] });
  const finish = (to: string) => {
    save(null);
    router.push(to);
  };

  // Keyed by place and content, so editing the recipe only unticks what changed.
  const ingredients = recipe.ingredients.map((i, n) => ({ key: `i${n}:${i.food.id}`, text: i.food.name, note: amountOf(i, factor, imperial) }));
  const steps = recipe.steps.map((text, n) => ({ key: `s${n}:${text}`, text, number: n + 1 }));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{recipe.name}</h1>
        <div role="group" aria-label="Servings" className="flex items-center gap-1">
          <Button type="button" variant="secondary" aria-label="One serving less" disabled={servings <= 1} onClick={() => save({ servings: servings - 1, done })}>
            −
          </Button>
          <span className="min-w-24 text-center text-sm font-medium">
            {servings} {servings === 1 ? "serving" : "servings"}
          </span>
          <Button type="button" variant="secondary" aria-label="One serving more" disabled={servings >= 100} onClick={() => save({ servings: servings + 1, done })}>
            +
          </Button>
        </div>
      </div>

      <Checklist title="Ingredients" items={ingredients} done={done} onToggle={toggle} />
      {steps.length > 0 ? (
        <Checklist title="Steps" items={steps} done={done} onToggle={toggle} />
      ) : (
        <p className="text-sm text-muted">No steps yet. Add them by editing the recipe.</p>
      )}
      {steps.length > 0 && factor !== 1 && <p className="text-xs text-muted">Amounts written in the steps don&apos;t change with servings.</p>}

      <Finish recipe={recipe} onLogged={() => finish("/nutrition")} onSkip={() => finish(RECIPES_PATH)} />
    </div>
  );
}

type Item = { key: string; text: string; note?: string; number?: number };

function Checklist({ title, items, done, onToggle }: { title: string; items: Item[]; done: string[]; onToggle: (key: string) => void }) {
  const count = items.filter((i) => done.includes(i.key)).length;
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="flex items-baseline justify-between gap-3 text-base font-semibold">
        {title}
        <span className="font-mono text-xs font-normal text-muted">
          {count} of {items.length}
        </span>
      </h2>
      <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
        {items.map((i) => {
          const checked = done.includes(i.key);
          return (
            <li key={i.key}>
              <label className="flex min-h-14 cursor-pointer items-start gap-3 px-4 py-3.5">
                <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-(--color-accent)" checked={checked} onChange={() => onToggle(i.key)} />
                <span className={`flex min-w-0 flex-1 flex-col gap-0.5 ${checked ? "text-muted line-through" : ""}`}>
                  <span className="text-base">
                    {i.number && <span className="text-muted">{i.number}. </span>}
                    {i.text}
                  </span>
                  {i.note && <span className="font-mono text-sm text-muted">{i.note}</span>}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Log what was eaten to one of today's meals, or finish without logging. */
function Finish({ recipe, onLogged, onSkip }: { recipe: Recipe; onLogged: () => void; onSkip: () => void }) {
  const meals = useMeals().data ?? [];
  const timeZone = useProfile().data?.timezone;
  const log = useLogFood();
  const [picked, setPicked] = useState<string>();
  const [amount, setAmount] = useState("1");
  const mealId = picked ?? (timeZone ? mealNow(meals, timeZone)?.id : undefined);
  const n = amount.trim() === "" ? Number.NaN : Number(amount);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!mealId || !timeZone || !(n > 0)) return;
    log.mutate({ mealId, day: dayKey(new Date(), timeZone), foodId: recipe.id, servingId: recipe.servingId, quantity: n }, { onSuccess: onLogged });
  }

  return (
    <form aria-label="Finish cooking" onSubmit={submit} className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4 md:p-5">
      <h2 className="text-base font-semibold">All done?</h2>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Servings you ate">
          <Input inputMode="decimal" value={amount} onFocus={selectAll} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="Meal">
          <Select value={mealId ?? ""} onChange={(e) => setPicked(e.target.value)}>
            {meals.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <ErrorText>{log.isError && "Could not log it. Try again."}</ErrorText>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={log.isPending || !mealId || !(n > 0)}>
          Log and finish
        </Button>
        <Button type="button" variant="secondary" onClick={onSkip}>
          Finish without logging
        </Button>
      </div>
    </form>
  );
}
