"use client";

import Link from "next/link";
import { use } from "react";
import { RecipeView } from "@/components/recipe-view";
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
      {recipe.data && <RecipeView recipe={recipe.data} />}
    </div>
  );
}
