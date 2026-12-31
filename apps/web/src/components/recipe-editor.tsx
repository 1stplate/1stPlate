"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { newStep, RecipeSteps } from "@/components/recipe-steps";
import { Button, ErrorText, Field, Input, Select, selectAll } from "@/components/ui";
import { type Food, foodNote, foodWeight, formatGrams, formatKcal, servingLabel, useFoodSearch } from "@/lib/food";
import { MACROS, macroLabels } from "@/lib/nutrition";
import { useProfile } from "@/lib/profile";
import { FREEZER_RATINGS, type Recipe, RECIPES_PATH, useDeleteRecipe, useSaveRecipe } from "@/lib/recipes";
import { MAX_SOURCE_LENGTH } from "@/lib/recipe-source";
import { MAX_STEP_LENGTH, MAX_STEPS, parseSteps } from "@/lib/steps";
import { type FoodUnit, foodToKg, formatFood } from "@/lib/units";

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
  return serving ? serving.massKg * n : foodToKg(n, item.how === "oz" ? "oz" : "g");
}

/** A recipe's ingredient back into the form, in the serving it was entered with when that still exists. */
function toItem(i: Recipe["ingredients"][number], massUnit: FoodUnit): Item {
  const serving = i.servingName ? i.food.servings.find((s) => s.name === i.servingName) : undefined;
  if (serving && i.quantity !== null) return { key: i.id, food: i.food, how: serving.id, amount: trim(i.quantity) };
  const only = i.food.massUnknown ? i.food.servings[0] : undefined;
  if (only) return { key: i.id, food: i.food, how: only.id, amount: trim(i.massKg / only.massKg) };
  return { key: i.id, food: i.food, how: massUnit, amount: formatFood(i.massKg, massUnit, 2) };
}

/** Build a recipe from foods: ingredients, how many servings it makes and, optionally, its cooked weight. */
export function RecipeEditor({ recipe }: { recipe?: Recipe }) {
  // The page stays mounted in the background, so a saved form is replaced with a clean one.
  const [round, setRound] = useState(0);
  // The form starts from weights in the user's unit, so wait for it.
  const massUnit = useProfile().data?.foodUnit;
  if (!massUnit) return null;
  return <RecipeForm key={round} recipe={recipe} massUnit={massUnit} onSaved={() => setRound(round + 1)} />;
}

function RecipeForm({ recipe, massUnit, onSaved }: { recipe?: Recipe; massUnit: FoodUnit; onSaved: () => void }) {
  const router = useRouter();
  const save = useSaveRecipe();
  const remove = useDeleteRecipe();
  const [name, setName] = useState(recipe?.name ?? "");
  const [servings, setServings] = useState(String(recipe?.servings ?? 1));
  const toUnit = (kg: number) => formatFood(kg, massUnit, 2);
  const [cooked, setCooked] = useState(recipe?.cookedMassKg ? toUnit(recipe.cookedMassKg) : "");
  const [items, setItems] = useState<Item[]>(() => recipe?.ingredients.map((i) => toItem(i, massUnit)) ?? []);
  const [steps, setSteps] = useState(() => {
    const saved = recipe?.steps.flatMap((text) => parseSteps(text)) ?? [];
    return (saved.length > 0 ? saved : [""]).map((text) => newStep(text));
  });
  const [source, setSource] = useState(recipe?.source ?? "");
  const [freezer, setFreezer] = useState(String(recipe?.freezerRating ?? ""));
  const [adding, setAdding] = useState(!recipe);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const stepList = steps.map((s) => s.text.trim()).filter(Boolean);
  const count = num(servings);
  const masses = items.map(massOf);
  const ingredientMass = masses.reduce((n, m) => n + (m > 0 ? m : 0), 0);
  const cookedMass = cooked.trim() ? foodToKg(num(cooked), massUnit) : null;
  const total = (key: "energyKcal" | `${(typeof MACROS)[number]}Kg`) =>
    items.reduce((n, item, i) => n + (masses[i] > 0 ? (item.food[key] * masses[i]) / 0.1 : 0), 0);

  const problem =
    !name.trim() ? "Name the recipe."
    : items.length === 0 ? "Add at least one ingredient."
    : masses.some((m) => !(m > 0)) ? "Every ingredient needs an amount."
    : !(Number.isInteger(count) && count >= 1 && count <= 100) ? "Servings is a whole number, 1 to 100."
    : cookedMass !== null && !(cookedMass > 0) ? "Cooked weight must be a number."
    : stepList.length > MAX_STEPS ? `Use up to ${MAX_STEPS} steps.`
    : stepList.some((t) => t.length > MAX_STEP_LENGTH) ? `Keep each step under ${MAX_STEP_LENGTH} characters.`
    : null;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (problem) return;
    const body = {
      name: name.trim(),
      servings: count,
      cookedMassKg: cookedMass,
      steps: stepList,
      source: source.trim() || null,
      freezerRating: freezer ? Number(freezer) : null,
      ingredients: items.map((item, i) => {
        const serving = item.food.servings.find((s) => s.id === item.how);
        return { foodId: item.food.id, servingName: serving?.name ?? null, quantity: serving ? num(item.amount) : null, massKg: masses[i] };
      }),
    };
    save.mutate({ id: recipe?.id, body }, {
      onSuccess: (saved) => {
        if (!recipe) onSaved();
        router.push(`${RECIPES_PATH}/${saved.id}`);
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

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Source (optional)">
          <Input maxLength={MAX_SOURCE_LENGTH} placeholder="A link, cookbook or person" value={source} onChange={(e) => setSource(e.target.value)} />
        </Field>
        <Field label="Freezer rating (optional)">
          <Select value={freezer} onChange={(e) => setFreezer(e.target.value)}>
            <option value="">Not rated</option>
            {FREEZER_RATINGS.map((label, i) => (
              <option key={label} value={i + 1}>
                {i + 1}: {label}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="label">Ingredients</h2>
        {items.length > 0 && (
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {items.map((item, i) => (
              <li key={item.key} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                <span className="min-w-0 flex-1 basis-[calc(100%-2.75rem)] sm:basis-48">
                  <span className="block truncate text-sm font-medium">{item.food.name}</span>
                  <span className="block truncate font-mono text-xs text-muted">
                    {masses[i] > 0 ? `${item.food.massUnknown ? "" : `${foodWeight(masses[i], massUnit)} · `}${formatKcal((item.food.energyKcal * masses[i]) / 0.1)} kcal` : "–"}
                  </span>
                </span>
                <Input
                  inputMode="decimal"
                  aria-label={`${item.food.name} amount`}
                  value={item.amount}
                  onFocus={selectAll}
                  onChange={(e) => update(item.key, { amount: e.target.value })}
                  className="order-1 w-20! sm:order-none"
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
                  className="order-1 min-w-0 flex-1 sm:order-none sm:max-w-48"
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

      <RecipeSteps steps={steps} onChange={setSteps} />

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
        <Link href={recipe ? `${RECIPES_PATH}/${recipe.id}` : RECIPES_PATH} className="flex min-h-10 items-center rounded-lg px-3 text-sm font-medium text-muted hover:bg-raised">
          Cancel
        </Link>
        {recipe &&
          (confirmingDelete ? (
            <span className="ml-auto flex flex-wrap items-center gap-2 text-sm">
              Delete “{recipe.name}”? Food already logged stays.
              <Button type="button" variant="danger" disabled={remove.isPending} onClick={() => remove.mutate(recipe.id, { onSuccess: () => router.push(RECIPES_PATH) })}>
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
