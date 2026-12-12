"use client";

import Link from "next/link";
import { RecipeEditor } from "@/components/recipe-editor";

export default function NewRecipePage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <Link href="/nutrition" className="text-sm text-muted hover:text-foreground">
        ← Nutrition
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">New recipe</h1>
      <RecipeEditor />
    </div>
  );
}
