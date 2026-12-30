"use client";

import Link from "next/link";
import { use } from "react";
import { RecipeEditor } from "@/components/recipe-editor";
import { ErrorText } from "@/components/ui";
import { RECIPES_PATH, useRecipe } from "@/lib/recipes";

export default function RecipePage({ params }: PageProps<"/nutrition/recipes/[id]">) {
  const { id } = use(params);
  const recipe = useRecipe(id);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <Link href={RECIPES_PATH} className="text-sm text-muted hover:text-foreground">
        ← Recipes
      </Link>
      {recipe.isPending && <p className="text-sm text-muted">Loading…</p>}
      <ErrorText>{recipe.isError && "Could not load this recipe. Reload to try again."}</ErrorText>
      {recipe.data === null && <p className="text-sm text-muted">This recipe does not exist.</p>}
      {recipe.data && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">{recipe.data.name}</h1>
            <Link href={`${RECIPES_PATH}/${id}/cook`} className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent hover:opacity-90">
              Start cooking
            </Link>
          </div>
          <RecipeEditor key={recipe.data.updatedAt} recipe={recipe.data} />
        </>
      )}
    </div>
  );
}
