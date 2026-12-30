"use client";

import Link from "next/link";
import { use } from "react";
import { FoodPage } from "@/components/food-page";
import { ErrorText } from "@/components/ui";
import { FOODS_PATH, useFood } from "@/lib/food";

export default function Page({ params }: PageProps<"/nutrition/foods/[id]">) {
  const { id } = use(params);
  const food = useFood(id);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <Link href={FOODS_PATH} className="text-sm text-muted hover:text-foreground">
        ← Foods
      </Link>
      {food.isPending && <p className="text-sm text-muted">Loading…</p>}
      <ErrorText>{food.isError && !food.data && "Could not load this food. Reload to try again."}</ErrorText>
      {food.data === null && <p className="text-sm text-muted">This food does not exist.</p>}
      {food.data && <FoodPage food={food.data} />}
    </div>
  );
}
