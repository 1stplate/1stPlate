"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { BarcodeScanner, expandUpcE } from "@/components/barcode-scanner";
import { Icon } from "@/components/icons";
import { LabelScan } from "@/components/label-scan";
import { MealScan } from "@/components/meal-scan";
import { Button, ErrorText, Field, Input, Select, selectAll } from "@/components/ui";
import {
  type Entry,
  entryAmount,
  type Food,
  findBarcode,
  foodNote,
  formatGrams,
  formatKcal,
  type Meal,
  servingLabel,
  totals,
  useBurned,
  useEditEntry,
  useFoodLog,
  useFoodSearch,
  useLogFood,
  useMeals,
  useRemoveEntry,
  useDeleteFood,
  useSaveFood,
  useSaveMeals,
} from "@/lib/food";
import { useRememberedOpen } from "@/lib/collapsed";
import type { LabelDraft } from "@/lib/label";
import { useScanStatus } from "@/lib/scan";
import { reveal, useLogRequest } from "@/lib/quick-log";
import { MACROS, macroLabels, resolveTarget } from "@/lib/nutrition";
import { addDays, dayKey, dayLabel } from "@/lib/schedule";
import type { UnitSystem } from "@/lib/units";
import type { NutritionTarget } from "@/lib/water";

const OZ_KG = 0.028349523125;
const num = (text: string) => (text.trim() === "" ? Number.NaN : Number(text));

/** Nutrition page: a day's food by meal, against the calorie and macro targets. */
export function FoodDiary({ unit, timeZone, target }: { unit: UnitSystem; timeZone: string; target: NutritionTarget }) {
  const today = dayKey(new Date(), timeZone);
  const [day, setDay] = useState(today);
  // Left open past midnight: move on with the day, unless looking at another one.
  const [lastToday, setLastToday] = useState(today);
  if (today !== lastToday) {
    setLastToday(today);
    if (day === lastToday) setDay(today);
  }
  const log = useFoodLog(day);
  const burned = useBurned(day);
  const meals = useMeals();
  const [adding, setAdding] = useState<string>();
  const [editingMeals, setEditingMeals] = useState(false);
  // From the dashboard's Log menu: open today's meal for this time of day once meals load.
  const [wantAdd, setWantAdd] = useState(false);
  const ref = useRef<HTMLElement>(null);
  useLogRequest("food", () => {
    setDay(today);
    setWantAdd(true);
  });
  useEffect(() => {
    if (!wantAdd || !meals.data?.length) return;
    const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hourCycle: "h23" }).format(new Date()));
    const slot = hour < 11 ? 0 : hour < 16 ? 1 : hour < 21 ? 2 : 3;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reacts to meals arriving
    setAdding(meals.data[Math.min(slot, meals.data.length - 1)].id);
    setWantAdd(false);
    reveal(ref.current);
  }, [wantAdd, meals.data, timeZone]);
  const entries = log.data ?? [];
  const live = meals.data ?? [];
  // Entries under a meal that was removed still show, under its old name.
  const gone = [...new Map(entries.filter((e) => !live.some((m) => m.id === e.mealId)).map((e) => [e.mealId, e.mealName])).entries()];

  return (
    <section ref={ref} aria-label="Food" className="flex flex-col rounded-xl border border-line bg-surface">
      <div className="flex items-center gap-1 px-4 pt-3 md:px-5">
        <Icon name="nutrition" size={15} className="text-muted" />
        <h2 className="label ml-1 flex-1">Food</h2>
        <button type="button" aria-label="Previous day" onClick={() => setDay(addDays(day, -1))} className="flex size-9 items-center justify-center rounded-md hover:bg-raised">
          <Icon name="chevron" size={16} className="rotate-180" />
        </button>
        <span className="min-w-24 text-center text-sm font-medium">{dayLabel(day, today)}</span>
        <button type="button" aria-label="Next day" onClick={() => setDay(addDays(day, 1))} className="flex size-9 items-center justify-center rounded-md hover:bg-raised">
          <Icon name="chevron" size={16} />
        </button>
      </div>
      <div className="px-4 pt-2 pb-4 md:px-5">
        <Totals entries={entries} target={target} burned={burned.data} />
      </div>
      <ErrorText>{(log.isError || meals.isError) && "Could not load food. Reload to try again."}</ErrorText>
      {(log.isPending || meals.isPending) && <p className="px-4 pb-4 text-sm text-muted md:px-5">Loading…</p>}
      {log.data && meals.data && (
        <div className="divide-y divide-line border-t border-line">
          {[...live.map((m) => [m.id, m.name] as const), ...gone].map(([id, name]) => (
            <MealSection
              key={id}
              id={id}
              name={name}
              entries={entries.filter((e) => e.mealId === id)}
              meals={live}
              unit={unit}
              adding={adding === id}
              onAdd={live.some((m) => m.id === id) ? () => setAdding(adding === id ? undefined : id) : undefined}
              addPanel={<AddFood mealId={id} day={day} unit={unit} onClose={() => setAdding(undefined)} />}
            />
          ))}
        </div>
      )}
      <div className="border-t border-line px-4 py-2 md:px-5">
        {editingMeals && meals.data ? (
          <MealsEditor meals={meals.data} onClose={() => setEditingMeals(false)} />
        ) : (
          <button type="button" onClick={() => setEditingMeals(true)} className="py-1 text-sm font-medium text-muted hover:text-foreground">
            Edit meals
          </button>
        )}
      </div>
    </section>
  );
}

function Bar({ value, target }: { value: number; target: number | null }) {
  if (!target) return null;
  const over = value > target;
  return (
    <span className="block h-1.5 w-full rounded-full bg-raised">
      <span className={`block h-full rounded-full ${over ? "bg-danger" : "bg-accent"}`} style={{ width: `${Math.min(100, (value / target) * 100)}%` }} />
    </span>
  );
}

type Burned = ReturnType<typeof useBurned>["data"];

function Totals({ entries, target, burned }: { entries: Entry[]; target: NutritionTarget; burned: Burned }) {
  const t = totals(entries);
  const base = resolveTarget(target);
  // Calories burned in workouts raise the day's calorie target.
  const goal = { ...base, kcal: base.kcal === null ? null : base.kcal + (burned?.kcal ?? 0) };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <span className="flex items-baseline gap-2">
          <span className="font-mono text-3xl font-medium tracking-tight">{formatKcal(t.kcal)}</span>
          <span className="text-sm text-muted">
            {goal.kcal ? `of ${formatKcal(goal.kcal)} kcal · ${formatKcal(Math.abs(goal.kcal - t.kcal))} ${t.kcal > goal.kcal ? "over" : "left"}` : "kcal"}
          </span>
        </span>
        <Bar value={t.kcal} target={goal.kcal} />
        {burned && burned.workouts.length > 0 && (
          <p className="text-xs text-muted">
            {burned.kcal > 0 && `+${formatKcal(burned.kcal)} kcal burned: `}
            {burned.workouts.map((w, i) => (
              <span key={w.id}>
                {i > 0 && " · "}
                <Link href={`/fitness/history/${w.id}`} className="hover:text-foreground hover:underline">
                  {w.name}
                </Link>
                {w.kcal !== null && ` ${w.estimated ? "~" : ""}${formatKcal(w.kcal)}`}
              </span>
            ))}
            {burned.needsWeight && ". Log your weight to estimate calories burned."}
          </p>
        )}
      </div>
      <div className="grid grid-cols-3 gap-3">
        {MACROS.map((m) => (
          <div key={m} className="flex flex-col gap-1">
            <span className="text-xs text-muted">{macroLabels[m]}</span>
            <span className="font-mono text-sm">
              {formatGrams(t[m])}
              {goal.grams[m] !== null && <span className="text-muted"> / {goal.grams[m]}</span>} g
            </span>
            <Bar value={t[m] * 1000} target={goal.grams[m]} />
          </div>
        ))}
      </div>
    </div>
  );
}

function MealSection({
  id,
  name,
  entries,
  meals,
  unit,
  adding,
  onAdd,
  addPanel,
}: {
  id: string;
  name: string;
  entries: Entry[];
  meals: Meal[];
  unit: UnitSystem;
  adding: boolean;
  onAdd?: () => void;
  addPanel: React.ReactNode;
}) {
  const [editing, setEditing] = useState<string>();
  // Remembered per meal on this device, across days.
  const [open, toggleOpen] = useRememberedOpen(`1stplate.meal-collapsed:${id}`);
  const kcal = totals(entries).kcal;
  const shown = open || adding;
  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-3 px-4 py-2.5 md:px-5">
        <h3 className="flex-1 font-medium">
          {entries.length > 0 ? (
            <button type="button" aria-expanded={shown} onClick={toggleOpen} className="-my-1 flex min-h-8 items-center gap-1.5 text-left">
              <Icon name="chevron" size={14} className={`text-muted transition-transform ${shown ? "rotate-90" : ""}`} />
              {name}
              {!shown && (
                <span className="text-sm font-normal text-muted">
                  · {entries.length} {entries.length === 1 ? "item" : "items"}
                </span>
              )}
            </button>
          ) : (
            name
          )}
        </h3>
        {entries.length > 0 && <span className="font-mono text-sm text-muted">{formatKcal(kcal)} kcal</span>}
        {onAdd && (
          <button
            type="button"
            aria-expanded={adding}
            onClick={onAdd}
            className="-my-1 flex min-h-8 items-center gap-1 rounded-md px-2 text-sm font-semibold text-accent hover:bg-raised"
          >
            <Icon name={adding ? "close" : "plus"} size={14} strokeWidth={2} />
            {adding ? "Close" : "Add"}
          </button>
        )}
      </div>
      {shown && entries.length > 0 && (
        <ul className="divide-y divide-line">
          {entries.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                aria-expanded={editing === e.id}
                onClick={() => setEditing(editing === e.id ? undefined : e.id)}
                className="flex w-full items-center gap-3 px-4 py-2 text-left hover:bg-raised md:px-5"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{e.name}</span>
                  <span className="block truncate text-xs text-muted">{[e.brand, entryAmount(e)].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="font-mono text-sm">{formatKcal(e.energyKcal)}</span>
              </button>
              {editing === e.id && <EntryEditor entry={e} meals={meals} unit={unit} onClose={() => setEditing(undefined)} />}
            </li>
          ))}
        </ul>
      )}
      {adding && <div className="border-t border-line bg-raised/40 px-4 py-3 md:px-5">{addPanel}</div>}
    </div>
  );
}

/** Change an entry's amount or meal, or delete it. */
function EntryEditor({ entry, meals, unit, onClose }: { entry: Entry; meals: Meal[]; unit: UnitSystem; onClose: () => void }) {
  const edit = useEditEntry();
  const remove = useRemoveEntry();
  const quick = entry.massKg === null;
  const byServing = entry.servingName !== null && entry.quantity !== null;
  const massUnit = unit === "imperial" ? "oz" : "g";
  const startAmount = byServing ? String(entry.quantity) : entry.massKg === null ? "" : String(Number((entry.massKg / (massUnit === "oz" ? OZ_KG : 0.001)).toFixed(1)));
  const [amount, setAmount] = useState(startAmount);
  const [mealId, setMealId] = useState(meals.some((m) => m.id === entry.mealId) ? entry.mealId : meals[0]?.id);
  const startKcal = String(Math.round(entry.energyKcal));
  const [kcal, setKcal] = useState(startKcal);
  const [problem, setProblem] = useState<string>();

  function save(e: React.FormEvent) {
    e.preventDefault();
    const body: Parameters<typeof edit.mutate>[0]["body"] = { mealId };
    if (quick) {
      if (!(num(kcal) >= 0)) return setProblem("Enter the calories.");
      // Unchanged numbers aren't sent: they'd come back rounded.
      if (kcal !== startKcal) body.energyKcal = num(kcal);
    } else {
      const n = num(amount);
      if (!(n > 0)) return setProblem("Enter an amount.");
      const changed = amount !== startAmount;
      if (changed && byServing) body.quantity = n;
      else if (changed) body.massKg = n * (massUnit === "oz" ? OZ_KG : 0.001);
    }
    edit.mutate({ id: entry.id, body }, { onSuccess: onClose });
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-3 bg-raised/40 px-4 py-3 md:px-5">
      <div className="flex flex-wrap items-end gap-3">
        {quick ? (
          <Field label="Calories">
            <Input inputMode="decimal" value={kcal} onFocus={selectAll} onChange={(e) => setKcal(e.target.value)} className="w-24!" />
          </Field>
        ) : (
          <Field label={byServing ? entry.servingName! : massUnit}>
            <Input inputMode="decimal" value={amount} onFocus={selectAll} onChange={(e) => setAmount(e.target.value)} className="w-24!" />
          </Field>
        )}
        <Field label="Meal">
          <Select value={mealId} onChange={(e) => setMealId(e.target.value)}>
            {meals.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="flex gap-2">
        <Button type="submit" disabled={edit.isPending}>
          Save
        </Button>
        <Button type="button" variant="danger" disabled={remove.isPending} onClick={() => remove.mutate(entry.id)}>
          Delete
        </Button>
        <Button type="button" variant="secondary" onClick={onClose} className="ml-auto">
          Cancel
        </Button>
      </div>
      <ErrorText>{problem || ((edit.isError || remove.isError) && "Could not save. Try again.")}</ErrorText>
    </form>
  );
}

type Step = { kind: "search" } | { kind: "scan" } | { kind: "photo" } | { kind: "quick" } | { kind: "create"; barcode?: string; draft?: LabelDraft } | { kind: "amount"; food: Food } | { kind: "edit"; food: Food };

/** Find a food (search, recent or barcode), pick an amount, add it. Or a quick add, or a new food. */
function AddFood({ mealId, day, unit, onClose }: { mealId: string; day: string; unit: UnitSystem; onClose: () => void }) {
  const [step, setStep] = useState<Step>({ kind: "search" });
  const [added, setAdded] = useState<string>();
  const [missing, setMissing] = useState<string>();
  const [lookupFailed, setLookupFailed] = useState(false);
  const done = (name: string) => {
    setAdded(name);
    setStep({ kind: "search" });
  };
  const onScan = useCallback(async (code: string) => {
    setMissing(undefined);
    setLookupFailed(false);
    let found: Awaited<ReturnType<typeof findBarcode>>;
    try {
      found = await findBarcode(code);
      if (found.length === 0 && code.length === 8) found = await findBarcode(expandUpcE(code));
    } catch {
      setLookupFailed(true);
      return setStep({ kind: "search" });
    }
    if (found[0]) setStep({ kind: "amount", food: found[0] });
    else {
      setMissing(code);
      setStep({ kind: "search" });
    }
  }, []);

  switch (step.kind) {
    case "scan":
      return <BarcodeScanner onScan={onScan} onClose={() => setStep({ kind: "search" })} />;
    case "amount":
      return (
        <AmountForm
          food={step.food}
          mealId={mealId}
          day={day}
          unit={unit}
          onAdded={done}
          onEdit={() => setStep({ kind: "edit", food: step.food })}
          onBack={() => setStep({ kind: "search" })}
        />
      );
    case "edit":
      return (
        <FoodForm
          food={step.food}
          onSaved={(food) => setStep({ kind: "amount", food })}
          onDeleted={() => setStep({ kind: "search" })}
          onBack={() => setStep({ kind: "amount", food: step.food })}
        />
      );
    case "photo":
      return (
        <MealScan
          mealId={mealId}
          day={day}
          unit={unit}
          onAdded={done}
          onLabel={(draft) => setStep({ kind: "create", draft })}
          onBack={() => setStep({ kind: "search" })}
        />
      );
    case "quick":
      return <QuickAdd mealId={mealId} day={day} onAdded={done} onBack={() => setStep({ kind: "search" })} />;
    case "create":
      return (
        <FoodForm
          barcode={step.barcode}
          draft={step.draft}
          onSaved={(food) => setStep({ kind: "amount", food })}
          onBack={() => setStep({ kind: "search" })}
        />
      );
    case "search":
      return (
        <FoodSearch
          added={added}
          missing={missing}
          lookupFailed={lookupFailed}
          onPick={(food) => setStep({ kind: "amount", food })}
          onScan={() => setStep({ kind: "scan" })}
          onPhoto={() => setStep({ kind: "photo" })}
          onQuick={() => setStep({ kind: "quick" })}
          onCreate={() => setStep({ kind: "create", barcode: missing })}
          onClose={onClose}
        />
      );
  }
}

function FoodSearch({
  added,
  missing,
  lookupFailed,
  onPick,
  onScan,
  onPhoto,
  onQuick,
  onCreate,
  onClose,
}: {
  added?: string;
  missing?: string;
  lookupFailed: boolean;
  onPick: (food: Food) => void;
  onScan: () => void;
  onPhoto: () => void;
  onQuick: () => void;
  onCreate: () => void;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const results = useFoodSearch(text);
  const scans = useScanStatus();
  const list = results.data ?? [];
  return (
    <div className="flex flex-col gap-3">
      {added && <p className="text-sm text-muted">Added {added}.</p>}
      <ErrorText>{lookupFailed && "Could not look up the barcode. Check your connection and try again."}</ErrorText>
      {missing && (
        <p className="text-sm">
          No food has barcode {missing}.{" "}
          <button type="button" onClick={onCreate} className="font-medium text-accent">
            Add it as a new food
          </button>
        </p>
      )}
      <div className="flex gap-2">
        <Input type="search" autoFocus aria-label="Search foods" placeholder="Search foods" value={text} onChange={(e) => setText(e.target.value)} />
        <Button type="button" variant="secondary" onClick={onScan} aria-label="Scan a barcode" title="Scan a barcode" className="flex items-center px-3">
          <Icon name="barcode" size={18} />
        </Button>
        {scans.data?.available && (
          <Button type="button" variant="secondary" onClick={onPhoto} aria-label="Log from a photo" title="Log from a photo" className="flex items-center px-3">
            <Icon name="camera" size={18} />
          </Button>
        )}
      </div>
      <span className="label">{text.trim() ? "Results" : "Recent"}</span>
      <ErrorText>{results.isError && "Could not search. Try again."}</ErrorText>
      {results.isSuccess && list.length === 0 && (
        <p className="text-sm text-muted">{text.trim() ? "No foods match." : "Foods you log show up here."}</p>
      )}
      {list.length > 0 && (
        <ul className="max-h-80 divide-y divide-line overflow-y-auto">
          {list.map((f) => (
            <li key={f.id}>
              <button type="button" onClick={() => onPick(f)} className="flex w-full items-center gap-3 py-2 text-left hover:bg-surface">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{f.name}</span>
                  <span className="block truncate text-xs text-muted">{[f.recipe && "Recipe", foodNote(f) || "Per 100 g"].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="shrink-0 font-mono text-xs text-muted">
                  {formatKcal(f.servings[0] ? (f.energyKcal * f.servings[0].massKg) / 0.1 : f.energyKcal)} kcal
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm font-medium">
        <button type="button" onClick={onQuick} className="text-accent">
          Quick add calories
        </button>
        <button type="button" onClick={onCreate} className="text-accent">
          New food
        </button>
        <Button type="button" onClick={onClose} className="ml-auto">
          Done
        </Button>
      </div>
    </div>
  );
}

/** How much of a food: a count of one of its servings, or a mass. */
function AmountForm({
  food,
  mealId,
  day,
  unit,
  onAdded,
  onEdit,
  onBack,
}: {
  food: Food;
  mealId: string;
  day: string;
  unit: UnitSystem;
  onAdded: (name: string) => void;
  /** Change the food itself; only for the person's own foods. */
  onEdit: () => void;
  onBack: () => void;
}) {
  const log = useLogFood();
  const massUnit = unit === "imperial" ? "oz" : "g";
  const [how, setHow] = useState(food.servings[0]?.id ?? massUnit);
  const serving = food.servings.find((s) => s.id === how);
  const [amount, setAmount] = useState(serving ? "1" : massUnit === "g" ? "100" : "1");
  const n = num(amount);
  const massKg = serving ? serving.massKg * n : how === "oz" ? n * OZ_KG : n / 1000;
  const factor = massKg / 0.1;

  function add(e: React.FormEvent) {
    e.preventDefault();
    if (!(n > 0)) return;
    const base = { mealId, day, foodId: food.id };
    log.mutate(serving ? { ...base, servingId: serving.id, quantity: n } : { ...base, massKg }, { onSuccess: () => onAdded(food.name) });
  }

  return (
    <form onSubmit={add} className="flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-medium">{food.name}</p>
          {food.brand && <p className="text-sm text-muted">{food.brand}</p>}
        </div>
        {food.custom && !food.recipe && (
          <button type="button" onClick={onEdit} className="text-sm font-medium text-accent">
            Edit food
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Amount">
          <Input inputMode="decimal" autoFocus value={amount} onFocus={selectAll} onChange={(e) => setAmount(e.target.value)} className="w-24!" />
        </Field>
        <Field label="Serving">
          <Select
            value={how}
            onChange={(e) => {
              const next = e.target.value;
              if ((next === "g") !== (how === "g")) setAmount(next === "g" ? "100" : "1");
              setHow(next);
            }}
          >
            {food.servings.map((s) => (
              <option key={s.id} value={s.id}>
                {servingLabel(s, food.massUnknown)}
              </option>
            ))}
            {!food.massUnknown && (
              <>
                <option value="g">grams</option>
                <option value="oz">ounces</option>
              </>
            )}
          </Select>
        </Field>
      </div>
      {n > 0 && (
        <p className="font-mono text-sm">
          {formatKcal(food.energyKcal * factor)} kcal
          <span className="text-muted">
            {" · "}
            {MACROS.map((m) => `${macroLabels[m][0]} ${formatGrams(food[`${m}Kg`] * factor)} g`).join(" · ")}
          </span>
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={log.isPending || !(n > 0)}>
          Add
        </Button>
        <Button type="button" variant="secondary" onClick={onBack}>
          Back
        </Button>
      </div>
      <ErrorText>{log.isError && "Could not add that. Try again."}</ErrorText>
    </form>
  );
}

function QuickAdd({ mealId, day, onAdded, onBack }: { mealId: string; day: string; onAdded: (name: string) => void; onBack: () => void }) {
  const log = useLogFood();
  const [name, setName] = useState("");
  const [kcal, setKcal] = useState("");
  const [grams, setGrams] = useState({ protein: "", carbs: "", fat: "" });
  const [problem, setProblem] = useState<string>();

  function add(e: React.FormEvent) {
    e.preventDefault();
    if (!(num(kcal) >= 0)) return setProblem("Enter the calories.");
    const kg = (text: string) => (num(text) >= 0 ? num(text) / 1000 : null);
    const label = name.trim() || "Quick add";
    log.mutate(
      { mealId, day, name: label, energyKcal: num(kcal), proteinKg: kg(grams.protein), carbsKg: kg(grams.carbs), fatKg: kg(grams.fat) },
      { onSuccess: () => onAdded(label) },
    );
  }

  return (
    <form onSubmit={add} className="flex flex-col gap-3">
      <p className="font-medium">Quick add</p>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Name (optional)">
          <Input value={name} onChange={(e) => setName(e.target.value)} className="w-44!" />
        </Field>
        <Field label="Calories">
          <Input inputMode="decimal" autoFocus value={kcal} onChange={(e) => setKcal(e.target.value)} className="w-24!" />
        </Field>
        {MACROS.map((m) => (
          <Field key={m} label={`${macroLabels[m]} (g)`}>
            <Input inputMode="decimal" value={grams[m]} onChange={(e) => setGrams({ ...grams, [m]: e.target.value })} className="w-20!" />
          </Field>
        ))}
      </div>
      <div className="flex gap-2">
        <Button type="submit" disabled={log.isPending}>
          Add
        </Button>
        <Button type="button" variant="secondary" onClick={onBack}>
          Back
        </Button>
      </div>
      <ErrorText>{problem || (log.isError && "Could not add that. Try again.")}</ErrorText>
    </form>
  );
}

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

/** A new food, or a change to one of the person's own (`food`). */
function FoodForm({
  barcode,
  draft,
  food,
  onSaved,
  onDeleted,
  onBack,
}: {
  barcode?: string;
  draft?: LabelDraft;
  food?: Food;
  onSaved: (food: Food) => void;
  onDeleted?: () => void;
  onBack: () => void;
}) {
  const save = useSaveFood();
  const remove = useDeleteFood();
  const [confirming, setConfirming] = useState(false);
  const [f, setF] = useState(() => {
    if (food) return fromFood(food);
    const start = { ...blankFood, barcode: barcode ?? "" };
    return draft ? fromDraft(draft, start) : start;
  });
  // Servings and barcodes past the first aren't in the form; an edit keeps them.
  const otherServings = food?.servings.slice(1).map(({ name, massKg }) => ({ name, massKg })) ?? [];
  const otherBarcodes = food?.barcodes.slice(1) ?? [];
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
          servings: [{ name: f.serving.trim() || "1 serving", massKg: grams / 1000 }, ...otherServings],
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
      <p className="font-medium">{food ? "Edit food" : "New food"}</p>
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

/** Rename, reorder, add and remove meals. */
function MealsEditor({ meals, onClose }: { meals: Meal[]; onClose: () => void }) {
  const save = useSaveMeals();
  const [list, setList] = useState<{ id?: string; key: string; name: string }[]>(meals.map((m) => ({ ...m, key: m.id })));
  const move = (i: number, by: number) => {
    const next = [...list];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    setList(next);
  };
  const named = list.filter((m) => m.name.trim());

  return (
    <form
      className="flex flex-col gap-2 py-2"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(
          named.map((m) => ({ id: m.id, name: m.name.trim() })),
          { onSuccess: onClose },
        );
      }}
    >
      <span className="label">Meals</span>
      {list.map((m, i) => (
        <div key={m.key} className="flex items-center gap-1">
          <Input aria-label="Meal name" value={m.name} maxLength={40} onChange={(e) => setList(list.map((x) => (x.key === m.key ? { ...x, name: e.target.value } : x)))} />
          <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="flex size-9 shrink-0 items-center justify-center rounded-md hover:bg-raised disabled:opacity-30">
            <Icon name="chevron" size={14} className="-rotate-90" />
          </button>
          <button type="button" aria-label="Move down" disabled={i === list.length - 1} onClick={() => move(i, 1)} className="flex size-9 shrink-0 items-center justify-center rounded-md hover:bg-raised disabled:opacity-30">
            <Icon name="chevron" size={14} className="rotate-90" />
          </button>
          <button type="button" aria-label="Remove" disabled={list.length === 1} onClick={() => setList(list.filter((x) => x.key !== m.key))} className="flex size-9 shrink-0 items-center justify-center rounded-md hover:bg-raised disabled:opacity-30">
            <Icon name="close" size={14} />
          </button>
        </div>
      ))}
      {list.length < 10 && (
        <button type="button" onClick={() => setList([...list, { key: crypto.randomUUID(), name: "" }])} className="self-start text-sm font-medium text-accent">
          + Add a meal
        </button>
      )}
      <p className="text-xs text-muted">Food already logged under a removed meal stays in your history.</p>
      <div className="flex gap-2">
        <Button type="submit" disabled={save.isPending || named.length === 0 || list.some((m) => m.id && !m.name.trim())}>
          Save
        </Button>
        <Button type="button" variant="secondary" onClick={onClose}>
          Cancel
        </Button>
      </div>
      <ErrorText>{save.isError && "Could not save meals. Try again."}</ErrorText>
    </form>
  );
}
