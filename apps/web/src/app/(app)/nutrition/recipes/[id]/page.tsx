"use client";

import Link from "next/link";
import { use } from "react";
import { RecipeEditor } from "@/components/recipe-editor";
import { ErrorText } from "@/components/ui";
import { useRecipe } from "@/lib/recipes";

export default function RecipePage({ params }: PageProps<"/nutrition/recipes/[id]">) {
  const { id } = use(params);
  const recipe = useRecipe(id);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <Link href="/nutrition" className="text-sm text-muted hover:text-foreground">
        ← Nutrition
      </Link>
      {recipe.isPending && <p className="text-sm text-muted">Loading…</p>}
      <ErrorText>{recipe.isError && "Could not load this recipe. Reload to try again."}</ErrorText>
      {recipe.data === null && <p className="text-sm text-muted">This recipe does not exist.</p>}
      {recipe.data && (
        <>
          <h1 className="text-2xl font-semibold tracking-tight">{recipe.data.name}</h1>
          <RecipeEditor key={recipe.data.updatedAt} recipe={recipe.data} />
        </>
      )}
    </div>
  );
}
