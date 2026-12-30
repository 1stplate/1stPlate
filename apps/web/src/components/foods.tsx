"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { BarcodeScanner, findScanned } from "@/components/barcode-scanner";
import { FoodForm } from "@/components/food-form";
import { Icon } from "@/components/icons";
import { Button, ErrorText, Input, PageHeader } from "@/components/ui";
import { type Food, foodNote, FOODS_PATH, formatKcal, useFoodSearch } from "@/lib/food";
import { RECIPES_PATH } from "@/lib/recipes";

type Mode = { kind: "list"; missing?: string; failed?: boolean } | { kind: "scan" } | { kind: "create"; barcode?: string };

/** A recipe opens as a recipe, any other food on its own page. */
const pathOf = (f: Food) => `${f.recipe ? RECIPES_PATH : FOODS_PATH}/${f.id}`;

/** The Nutrition area's Foods section: every food in the app, and the person's own. */
export function Foods() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>({ kind: "list" });
  const [text, setText] = useState("");
  const [mine, setMine] = useState(false);
  const results = useFoodSearch(text, mine);
  const list = results.data ?? [];
  const open = useCallback(
    (food: Food) => {
      setMode({ kind: "list" });
      router.push(pathOf(food));
    },
    [router],
  );
  const onScan = useCallback(
    async (code: string) => {
      try {
        const [food] = await findScanned(code);
        if (food) open(food);
        else setMode({ kind: "list", missing: code });
      } catch {
        setMode({ kind: "list", failed: true });
      }
    },
    [open],
  );

  if (mode.kind === "scan") return <BarcodeScanner onScan={onScan} onClose={() => setMode({ kind: "list" })} />;
  if (mode.kind === "create") return <FoodForm barcode={mode.barcode} onSaved={open} onBack={() => setMode({ kind: "list" })} />;

  const words = text.trim() !== "";
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Foods">
        <Button type="button" onClick={() => setMode({ kind: "create" })} className="flex items-center gap-2">
          <Icon name="plus" size={16} />
          New food
        </Button>
      </PageHeader>
      <div className="flex flex-col gap-3">
        <div className="flex gap-2">
          <Input type="search" aria-label="Search foods" placeholder={mine ? "Search my foods" : "Search all foods"} value={text} onChange={(e) => setText(e.target.value)} />
          <Button type="button" variant="secondary" onClick={() => setMode({ kind: "scan" })} aria-label="Scan a barcode" title="Scan a barcode" className="flex items-center px-3">
            <Icon name="barcode" size={18} />
          </Button>
        </div>
        <div role="group" aria-label="Show" className="flex gap-2">
          {[false, true].map((own) => (
            <button
              key={String(own)}
              type="button"
              aria-pressed={mine === own}
              onClick={() => setMine(own)}
              className={`min-h-9 rounded-full border px-4 text-sm font-medium ${mine === own ? "border-accent bg-accent-soft text-accent" : "border-line text-muted hover:text-foreground"}`}
            >
              {own ? "My foods" : "All foods"}
            </button>
          ))}
        </div>
      </div>
      {mode.missing && (
        <p className="text-sm">
          No food has barcode {mode.missing}.{" "}
          <button type="button" onClick={() => setMode({ kind: "create", barcode: mode.missing })} className="font-medium text-accent">
            Add it as a new food
          </button>
        </p>
      )}
      <ErrorText>{mode.failed && "Could not look up the barcode. Check your connection and try again."}</ErrorText>
      <section aria-label={words ? "Results" : mine ? "My foods" : "Recent"} className="flex flex-col gap-3">
        {(words || !mine) && <h2 className="text-base font-semibold">{words ? "Results" : "Recent"}</h2>}
        <ErrorText>{results.isError && "Could not load foods. Try again."}</ErrorText>
        {results.isPending && <p className="text-sm text-muted">Loading…</p>}
        {results.isSuccess && list.length === 0 && (
          <p className="text-sm text-muted">{words ? "No foods match." : mine ? "Foods you add show up here." : "Foods you log show up here. Search to find any other."}</p>
        )}
        {list.length > 0 && (
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {list.map((f) => (
              <li key={f.id}>
                <Link href={pathOf(f)} className="flex items-center gap-3 px-4 py-3 hover:bg-raised md:px-5">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{f.name}</span>
                    <span className="block truncate text-xs text-muted">
                      {[f.recipe ? "Recipe" : f.custom && !mine && "My food", foodNote(f) || "Per 100 g"].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-xs text-muted">{formatKcal(f.servings[0] ? (f.energyKcal * f.servings[0].massKg) / 0.1 : f.energyKcal)} kcal</span>
                  <Icon name="chevron" size={16} className="shrink-0 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
