"use client";

import Link from "next/link";
import { formatGrams, formatKcal } from "@/lib/food";
import { MACROS, macroLabels } from "@/lib/nutrition";
import { useProfile } from "@/lib/profile";
import { amountOf, type Recipe, RECIPES_PATH } from "@/lib/recipes";

const card = "divide-y divide-line rounded-xl border border-line bg-surface";

/** A recipe to read: what a serving holds, its ingredients and steps. Editing and cooking are a tap away. */
export function RecipeView({ recipe }: { recipe: Recipe }) {
  const imperial = useProfile().data?.unitSystem === "imperial";
  const perServing = recipe.servingMassKg / 0.1;
  const path = `${RECIPES_PATH}/${recipe.id}`;
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">{recipe.name}</h1>
        <p className="text-sm text-muted">
          Makes {recipe.servings} {recipe.servings === 1 ? "serving" : "servings"}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href={`${path}/cook`} className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent hover:opacity-90">
          Start cooking
        </Link>
        <Link href={`${path}/edit`} className="rounded-lg border border-line px-4 py-2 text-sm font-medium hover:bg-raised">
          Edit
        </Link>
      </div>

      <section aria-label="Per serving" className="rounded-xl border border-line bg-surface p-4">
        <h2 className="label">Per serving</h2>
        <p className="mt-1 font-mono text-sm">
          {formatKcal(recipe.energyKcal * perServing)} kcal
          <span className="text-muted"> · {MACROS.map((m) => `${macroLabels[m][0]} ${formatGrams(recipe[`${m}Kg`] * perServing)} g`).join(" · ")}</span>
        </p>
      </section>

      <section aria-label="Ingredients" className="flex flex-col gap-3">
        <h2 className="text-base font-semibold">Ingredients</h2>
        <ul className={card}>
          {recipe.ingredients.map((i) => (
            <li key={i.id} className="flex flex-col gap-0.5 px-4 py-3">
              <span className="text-sm font-medium">{i.food.name}</span>
              <span className="font-mono text-xs text-muted">{amountOf(i, imperial)}</span>
            </li>
          ))}
        </ul>
      </section>

      {recipe.steps.length > 0 && (
        <section aria-label="Steps" className="flex flex-col gap-3">
          <h2 className="text-base font-semibold">Steps</h2>
          <ol className={card}>
            {recipe.steps.map((step, n) => (
              <li key={n} className="flex gap-3 px-4 py-3 text-sm">
                <span className="font-mono text-muted">{n + 1}</span>
                <span className="min-w-0">{step}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
