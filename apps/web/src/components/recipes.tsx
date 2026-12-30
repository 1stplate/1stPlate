"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { ErrorText, Input, PageHeader } from "@/components/ui";
import { formatKcal } from "@/lib/food";
import { type RecipeSummary, RECIPES_PATH, useRecipes } from "@/lib/recipes";

const perServing = (r: RecipeSummary) => (r.energyKcal * r.servingMassKg) / 0.1;

/** The Nutrition area's Recipes section: search them, open one, or start a new one. */
export function Recipes() {
  const recipes = useRecipes();
  const [search, setSearch] = useState("");
  const all = recipes.data ?? [];
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const list = all.filter((r) => words.every((w) => r.name.toLowerCase().includes(w)));
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Recipes">
        <Link href={`${RECIPES_PATH}/new`} className="flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent hover:opacity-90">
          <Icon name="plus" size={16} />
          New recipe
        </Link>
      </PageHeader>
      <ErrorText>{recipes.isError && "Could not load recipes. Reload to try again."}</ErrorText>
      {recipes.isPending && <p className="text-sm text-muted">Loading…</p>}
      {recipes.data && all.length === 0 && <p className="text-sm text-muted">Build a recipe from foods, then cook it and log it by the serving.</p>}
      {all.length > 0 && (
        <>
          <Input type="search" aria-label="Search recipes" placeholder="Search recipes" value={search} onChange={(e) => setSearch(e.target.value)} />
          {list.length === 0 ? (
            <p className="text-sm text-muted">No recipes match.</p>
          ) : (
            <ul aria-label="Recipes" className="divide-y divide-line rounded-xl border border-line bg-surface">
              {list.map((r) => (
                <li key={r.id}>
                  <Link href={`${RECIPES_PATH}/${r.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-raised md:px-5">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{r.name}</span>
                      <span className="block truncate text-xs text-muted">
                        Makes {r.servings} {r.servings === 1 ? "serving" : "servings"}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-xs text-muted">{formatKcal(perServing(r))} kcal</span>
                    <Icon name="chevron" size={16} className="text-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
