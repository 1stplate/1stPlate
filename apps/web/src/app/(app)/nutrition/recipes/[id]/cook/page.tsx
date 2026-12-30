"use client";

import Link from "next/link";
import { use } from "react";
import { CookRecipe } from "@/components/cook-recipe";
import { ErrorText } from "@/components/ui";
import { RECIPES_PATH, useRecipe } from "@/lib/recipes";

export default function CookPage({ params }: PageProps<"/nutrition/recipes/[id]/cook">) {
  const { id } = use(params);
  const recipe = useRecipe(id);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <Link href={recipe.data ? `${RECIPES_PATH}/${id}` : RECIPES_PATH} className="text-sm text-muted hover:text-foreground">
        ← {recipe.data ? "Recipe" : "Recipes"}
      </Link>
      {recipe.isPending && <p className="text-sm text-muted">Loading…</p>}
      <ErrorText>{recipe.isError && !recipe.data && "Could not load this recipe. Reload to try again."}</ErrorText>
      {recipe.data === null && <p className="text-sm text-muted">This recipe does not exist.</p>}
      {recipe.data && <CookRecipe key={id} recipe={recipe.data} />}
    </div>
  );
}
