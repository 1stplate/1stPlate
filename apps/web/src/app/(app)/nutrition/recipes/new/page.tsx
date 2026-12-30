"use client";

import Link from "next/link";
import { RecipeEditor } from "@/components/recipe-editor";
import { RECIPES_PATH } from "@/lib/recipes";

export default function NewRecipePage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <Link href={RECIPES_PATH} className="text-sm text-muted hover:text-foreground">
        ← Recipes
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">New recipe</h1>
      <RecipeEditor />
    </div>
  );
}
