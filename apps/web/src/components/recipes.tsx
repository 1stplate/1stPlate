"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { ErrorText, Input, PageHeader, Select } from "@/components/ui";
import { useDragSort } from "@/lib/drag-sort";
import { formatGrams } from "@/lib/food";
import { perServing, RECIPE_SORTS, type RecipeSort, sortRecipes } from "@/lib/recipe-sort";
import { type RecipeSummary, RECIPES_PATH, useRecipeOrder, useRecipes } from "@/lib/recipes";

const SORT_KEY = "1stplate:recipe-sort";
const isSort = (value: string | null): value is RecipeSort => RECIPE_SORTS.some((s) => s.value === value);

/** How the list is sorted, remembered on this device. */
function useSort() {
  const [by, setBy] = useState<RecipeSort>(() => {
    try {
      const saved = localStorage.getItem(SORT_KEY);
      return isSort(saved) ? saved : "manual";
    } catch {
      return "manual";
    }
  });
  const change = (next: string) => {
    if (!isSort(next)) return;
    setBy(next);
    try {
      localStorage.setItem(SORT_KEY, next);
    } catch {
      // Storage is a convenience; the list still sorts without it.
    }
  };
  return [by, change] as const;
}

/** The line under a recipe's name: its servings, and what the list is sorted by. */
function rowNote(r: RecipeSummary, by: RecipeSort) {
  const servings = `Servings: ${r.servings}`;
  if (by === "manual" || by === "name") return servings;
  const label = RECIPE_SORTS.find((s) => s.value === by)!.label;
  const value = by === "freezer" ? (r.freezerRating ? `${r.freezerRating}/5` : "Not rated") : `${formatGrams(perServing(r, `${by}Kg`))} g`;
  return `${servings} · ${label}: ${value}`;
}

/** The Nutrition area's Recipes section: search them, open one, or start a new one. */
export function Recipes() {
  const recipes = useRecipes();
  const [search, setSearch] = useState("");
  const { ordered: all, move, failed } = useRecipeOrder(recipes.data ?? []);
  const sort = useDragSort(move, 0);
  const [by, setBy] = useSort();
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const list = sortRecipes(all, by).filter((r) => words.every((w) => r.name.toLowerCase().includes(w)));
  // Only the full list in its own order says where a moved recipe goes.
  const movable = by === "manual" && words.length === 0 && all.length > 1;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Recipes">
        <Link href={`${RECIPES_PATH}/new`} className="flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent hover:opacity-90">
          <Icon name="plus" size={16} />
          New recipe
        </Link>
      </PageHeader>
      <ErrorText>{recipes.isError && "Could not load recipes. Reload to try again."}{failed && "Could not save the new order."}</ErrorText>
      {recipes.isPending && <p className="text-sm text-muted">Loading…</p>}
      {recipes.data && all.length === 0 && <p className="text-sm text-muted">Build a recipe from foods, then cook it and log it by the serving.</p>}
      {all.length > 0 && (
        <>
          <div className="flex gap-2">
            <Input type="search" aria-label="Search recipes" placeholder="Search recipes" value={search} onChange={(e) => setSearch(e.target.value)} className="min-w-0 flex-1" />
            <Select aria-label="Sort by" value={by} onChange={(e) => setBy(e.target.value)} className="w-auto! shrink-0">
              {RECIPE_SORTS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
          </div>
          {list.length === 0 ? (
            <p className="text-sm text-muted">No recipes match.</p>
          ) : (
            <div className="rounded-xl border border-line bg-surface">
              <ol aria-label="Recipes" {...sort.list}>
                {list.map((r, i) => (
                  <li
                    key={r.id}
                    {...sort.item(i)}
                    className="flex items-stretch border-line bg-surface not-first:border-t first:rounded-t-xl last:rounded-b-xl data-dragging:shadow-lg"
                  >
                    {movable && (
                      <button
                        type="button"
                        {...sort.handle(i)}
                        title="Drag to move"
                        aria-label={`Move ${r.name}, with the up and down arrow keys`}
                        onKeyDown={(e) => {
                          if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                          e.preventDefault();
                          move(i, e.key === "ArrowUp" ? i - 1 : i + 1);
                        }}
                        className="flex shrink-0 select-none items-center rounded-l-xl pl-3 pr-2 text-muted hover:text-foreground md:pl-4"
                      >
                        <Icon name="grip" size={18} />
                      </button>
                    )}
                    <Link href={`${RECIPES_PATH}/${r.id}`} className={`flex min-w-0 flex-1 items-center gap-3 rounded-xl py-3 pr-4 hover:bg-raised md:pr-5 ${movable ? "pl-2" : "pl-4 md:pl-5"}`}>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{r.name}</span>
                        <span className="block truncate text-xs text-muted">
                          {rowNote(r, by)}
                        </span>
                      </span>
                      <Icon name="chevron" size={16} className="text-muted" />
                    </Link>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </>
      )}
    </div>
  );
}
