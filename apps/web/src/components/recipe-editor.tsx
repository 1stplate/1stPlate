"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { Button, ErrorText, Field, Input, Select, selectAll } from "@/components/ui";
import { type Food, foodNote, formatGrams, formatKcal, servingLabel, useFoodSearch } from "@/lib/food";
import { MACROS, macroLabels } from "@/lib/nutrition";
import { useProfile } from "@/lib/profile";
import { type Recipe, type RecipeSummary, RECIPES_PATH, useDeleteRecipe, useRecipes, useSaveRecipe } from "@/lib/recipes";

const OZ_KG = 0.028349523125;
const num = (text: string) => (text.trim() === "" ? Number.NaN : Number(text));
/** Up to two decimals, no trailing zeros. */
const trim = (n: number) => String(Number(n.toFixed(2)));

/** An ingredient as typed: a count of one of the food's servings, or grams or ounces. */
type Item = { key: string; food: Food; how: string; amount: string };

/** The amount in kg, or NaN while it isn't a positive number. */
function massOf(item: Item) {
  const n = num(item.amount);
  if (!(n > 0)) return Number.NaN;
  const serving = item.food.servings.find((s) => s.id === item.how);
  return serving ? serving.massKg * n : item.how === "oz" ? n * OZ_KG : n / 1000;
}

/** A recipe's ingredient back into the form, in the serving it was entered with when that still exists. */
function toItem(i: Recipe["ingredients"][number], massUnit: "g" | "oz"): Item {
  const serving = i.servingName ? i.food.servings.find((s) => s.name === i.servingName) : undefined;
  if (serving && i.quantity !== null) return { key: i.id, food: i.food, how: serving.id, amount: trim(i.quantity) };
  const only = i.food.massUnknown ? i.food.servings[0] : undefined;
  if (only) return { key: i.id, food: i.food, how: only.id, amount: trim(i.massKg / only.massKg) };
  return { key: i.id, food: i.food, how: massUnit, amount: trim(massUnit === "oz" ? i.massKg / OZ_KG : i.massKg * 1000) };
}

/** Build a recipe from foods: ingredients, how many servings it makes and, optionally, its cooked weight. */
export function RecipeEditor({ recipe }: { recipe?: Recipe }) {
  // The page stays mounted in the background, so a saved form is replaced with a clean one.
  const [round, setRound] = useState(0);
  return <RecipeForm key={round} recipe={recipe} onSaved={() => setRound(round + 1)} />;
}

function RecipeForm({ recipe, onSaved }: { recipe?: Recipe; onSaved: () => void }) {
  const router = useRouter();
  const massUnit = useProfile().data?.unitSystem === "imperial" ? "oz" : "g";
  const save = useSaveRecipe();
  const remove = useDeleteRecipe();
  const [name, setName] = useState(recipe?.name ?? "");
  const [servings, setServings] = useState(String(recipe?.servings ?? 1));
  const toUnit = (kg: number) => trim(massUnit === "oz" ? kg / OZ_KG : kg * 1000);
  const [cooked, setCooked] = useState(recipe?.cookedMassKg ? toUnit(recipe.cookedMassKg) : "");
  const [items, setItems] = useState<Item[]>(() => recipe?.ingredients.map((i) => toItem(i, massUnit)) ?? []);
  const [adding, setAdding] = useState(!recipe);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const count = num(servings);
  const masses = items.map(massOf);
  const ingredientMass = masses.reduce((n, m) => n + (m > 0 ? m : 0), 0);
  const cookedMass = cooked.trim() ? (massUnit === "oz" ? num(cooked) * OZ_KG : num(cooked) / 1000) : null;
  const total = (key: "energyKcal" | `${(typeof MACROS)[number]}Kg`) =>
    items.reduce((n, item, i) => n + (masses[i] > 0 ? (item.food[key] * masses[i]) / 0.1 : 0), 0);

  const problem =
    !name.trim() ? "Name the recipe."
    : items.length === 0 ? "Add at least one ingredient."
    : masses.some((m) => !(m > 0)) ? "Every ingredient needs an amount."
    : !(Number.isInteger(count) && count >= 1 && count <= 100) ? "Servings is a whole number, 1 to 100."
    : cookedMass !== null && !(cookedMass > 0) ? "Cooked weight must be a number."
    : null;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (problem) return;
    const body = {
      name: name.trim(),
      servings: count,
      cookedMassKg: cookedMass,
      ingredients: items.map((item, i) => {
        const serving = item.food.servings.find((s) => s.id === item.how);
        return { foodId: item.food.id, servingName: serving?.name ?? null, quantity: serving ? num(item.amount) : null, massKg: masses[i] };
      }),
    };
    save.mutate({ id: recipe?.id, body }, {
      onSuccess: () => {
        if (!recipe) onSaved();
        router.push("/nutrition");
      },
    });
  }

  const update = (key: string, change: Partial<Item>) => setItems((all) => all.map((it) => (it.key === key ? { ...it, ...change } : it)));

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <Field label="Name">
          <Input autoFocus={!recipe} maxLength={140} placeholder="e.g. Overnight oats" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Makes (servings)">
          <Input inputMode="numeric" value={servings} onFocus={selectAll} onChange={(e) => setServings(e.target.value)} className="sm:w-32!" />
        </Field>
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="label">Ingredients</h2>
        {items.length > 0 && (
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {items.map((item, i) => (
              <li key={item.key} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                <span className="min-w-0 flex-1 basis-48">
                  <span className="block truncate text-sm font-medium">{item.food.name}</span>
                  <span className="block truncate font-mono text-xs text-muted">
                    {masses[i] > 0 ? `${item.food.massUnknown ? "" : `${formatGrams(masses[i])} g · `}${formatKcal((item.food.energyKcal * masses[i]) / 0.1)} kcal` : "–"}
                  </span>
                </span>
                <Input
                  inputMode="decimal"
                  aria-label={`${item.food.name} amount`}
                  value={item.amount}
                  onFocus={selectAll}
                  onChange={(e) => update(item.key, { amount: e.target.value })}
                  className="w-20!"
                />
                <Select
                  aria-label={`${item.food.name} serving`}
                  value={item.how}
                  onChange={(e) => {
                    const next = e.target.value;
                    const toMass = next === "g" || next === "oz";
                    const fromMass = item.how === "g" || item.how === "oz";
                    update(item.key, { how: next, ...(toMass !== fromMass && { amount: next === "g" ? "100" : "1" }) });
                  }}
                  className="max-w-48"
                >
                  {item.food.servings.map((s) => (
                    <option key={s.id} value={s.id}>
                      {servingLabel(s, item.food.massUnknown)}
                    </option>
                  ))}
                  {!item.food.massUnknown && (
                    <>
                      <option value="g">grams</option>
                      <option value="oz">ounces</option>
                    </>
                  )}
                </Select>
                <button
                  type="button"
                  aria-label={`Remove ${item.food.name}`}
                  onClick={() => setItems((all) => all.filter((it) => it.key !== item.key))}
                  className="flex size-8 items-center justify-center rounded-md text-danger hover:bg-danger-soft"
                >
                  <Icon name="close" size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {adding ? (
          <IngredientSearch
            exclude={recipe?.id}
            onPick={(food) => {
              const first = food.servings[0];
              setItems((all) => [...all, { key: crypto.randomUUID(), food, how: first?.id ?? massUnit, amount: first ? "1" : massUnit === "g" ? "100" : "1" }]);
            }}
            onDone={() => setAdding(false)}
          />
        ) : (
          <button type="button" onClick={() => setAdding(true)} className="flex items-center gap-1 self-start text-sm font-medium text-accent">
            <Icon name="plus" size={15} strokeWidth={2} />
            Add ingredient
          </button>
        )}
      </section>

      <Field label={`Cooked weight (${massUnit}, optional)`}>
        <Input
          inputMode="decimal"
          placeholder={ingredientMass > 0 ? `${toUnit(ingredientMass)}, the ingredients' total` : "Weigh it once cooked"}
          value={cooked}
          onChange={(e) => setCooked(e.target.value)}
          className="sm:w-64!"
        />
      </Field>

      {count >= 1 && ingredientMass > 0 && (
        <div className="rounded-xl border border-line bg-surface p-4">
          <p className="label">Per serving</p>
          <p className="mt-1 font-mono text-sm">
            {formatKcal(total("energyKcal") / count)} kcal
            <span className="text-muted">
              {" · "}
              {MACROS.map((m) => `${macroLabels[m][0]} ${formatGrams(total(`${m}Kg`) / count)} g`).join(" · ")}
              {" · "}
              {toUnit((cookedMass && cookedMass > 0 ? cookedMass : ingredientMass) / count)} {massUnit}
            </span>
          </p>
        </div>
      )}

      <ErrorText>{(save.isError && "Could not save the recipe. Try again.") || (remove.isError && "Could not delete the recipe. Try again.")}</ErrorText>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={save.isPending || Boolean(problem)} title={problem ?? undefined}>
          {save.isPending ? "Saving…" : "Save recipe"}
        </Button>
        <Link href="/nutrition" className="flex min-h-10 items-center rounded-lg px-3 text-sm font-medium text-muted hover:bg-raised">
          Cancel
        </Link>
        {recipe &&
          (confirmingDelete ? (
            <span className="ml-auto flex flex-wrap items-center gap-2 text-sm">
              Delete “{recipe.name}”? Food already logged stays.
              <Button type="button" variant="danger" disabled={remove.isPending} onClick={() => remove.mutate(recipe.id, { onSuccess: () => router.push("/nutrition") })}>
                Yes, delete
              </Button>
              <Button type="button" variant="secondary" onClick={() => setConfirmingDelete(false)}>
                Keep
              </Button>
            </span>
          ) : (
            <Button type="button" variant="danger" onClick={() => setConfirmingDelete(true)} className="ml-auto">
              Delete
            </Button>
          ))}
      </div>
      {problem && items.length > 0 && <p className="text-xs text-muted">{problem}</p>}
    </form>
  );
}

/** Search foods to add as ingredients; each pick adds one and keeps the search open. */
function IngredientSearch({ exclude, onPick, onDone }: { exclude?: string; onPick: (food: Food) => void; onDone: () => void }) {
  const [text, setText] = useState("");
  const results = useFoodSearch(text);
  const list = (results.data ?? []).filter((f) => f.id !== exclude);
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line p-3">
      <div className="flex gap-2">
        <Input type="search" autoFocus aria-label="Search foods" placeholder="Search foods" value={text} onChange={(e) => setText(e.target.value)} />
        <Button type="button" variant="secondary" onClick={onDone}>
          Done
        </Button>
      </div>
      <span className="label">{text.trim() ? "Results" : "Recent"}</span>
      <ErrorText>{results.isError && "Could not search. Try again."}</ErrorText>
      {results.isSuccess && list.length === 0 && <p className="text-sm text-muted">{text.trim() ? "No foods match." : "Search for a food."}</p>}
      {list.length > 0 && (
        <ul className="max-h-72 divide-y divide-line overflow-y-auto">
          {list.map((f) => (
            <li key={f.id}>
              <button
                type="button"
                onClick={() => {
                  onPick(f);
                  setText("");
                }}
                className="flex w-full items-center gap-3 py-2 text-left hover:bg-surface"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{f.name}</span>
                  <span className="block truncate text-xs text-muted">{[f.recipe && "Recipe", foodNote(f) || "Per 100 g"].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="text-sm text-muted">Add</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Nutrition page: the user's recipes, each a tap from editing, with a way to start one. */
export function RecipesCard() {
  const recipes = useRecipes();
  const list = recipes.data ?? [];
  return (
    <section aria-label="Recipes" className="flex flex-col rounded-xl border border-line bg-surface">
      <div className="flex items-center gap-2 px-4 pt-3 md:px-5">
        <Icon name="list" size={15} className="text-muted" />
        <h2 className="label ml-1 flex-1">Recipes</h2>
        <Link
          href={`${RECIPES_PATH}/new`}
          className="-my-1 flex min-h-8 items-center gap-1 rounded-md px-2 text-xs font-semibold text-accent hover:bg-raised"
        >
          <Icon name="plus" size={14} strokeWidth={2} />
          New recipe
        </Link>
      </div>
      <ErrorText>{recipes.isError && "Could not load recipes."}</ErrorText>
      {recipes.isPending ? (
        <p className="px-4 py-3 text-sm text-muted md:px-5">Loading…</p>
      ) : list.length === 0 ? (
        <p className="px-4 pt-2 pb-4 text-sm text-muted md:px-5">Build a recipe from foods, then log it by the serving.</p>
      ) : (
        <ul className="mt-2 divide-y divide-line border-t border-line">
          {list.map((r) => (
            <li key={r.id}>
              <Link href={`${RECIPES_PATH}/${r.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-raised md:px-5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{r.name}</span>
                  <span className="block truncate text-xs text-muted">Makes {r.servings} {r.servings === 1 ? "serving" : "servings"}</span>
                </span>
                <span className="shrink-0 font-mono text-xs text-muted">{formatKcal(perServing(r))} kcal</span>
                <Icon name="chevron" size={16} className="text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const perServing = (r: RecipeSummary) => (r.energyKcal * r.servingMassKg) / 0.1;
