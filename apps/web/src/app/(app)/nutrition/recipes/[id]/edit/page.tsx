"use client";

import Link from "next/link";
import { use } from "react";
import { RecipeEditor } from "@/components/recipe-editor";
import { ErrorText } from "@/components/ui";
import { RECIPES_PATH, useRecipe } from "@/lib/recipes";

export default function EditRecipePage({ params }: PageProps<"/nutrition/recipes/[id]/edit">) {
  const { id } = use(params);
  const recipe = useRecipe(id);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <Link href={recipe.data ? `${RECIPES_PATH}/${id}` : RECIPES_PATH} className="text-sm text-muted hover:text-foreground">
        ← {recipe.data ? "Recipe" : "Recipes"}
      </Link>
      {recipe.isPending && <p className="text-sm text-muted">Loading…</p>}
      <ErrorText>{recipe.isError && "Could not load this recipe. Reload to try again."}</ErrorText>
      {recipe.data === null && <p className="text-sm text-muted">This recipe does not exist.</p>}
      {recipe.data && (
        <>
          <h1 className="text-2xl font-semibold tracking-tight">Edit recipe</h1>
          <RecipeEditor key={recipe.data.updatedAt} recipe={recipe.data} />
        </>
      )}
    </div>
  );
}
