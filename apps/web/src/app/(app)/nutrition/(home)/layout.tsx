import type { ReactNode } from "react";
import { NutritionNav } from "@/components/section-nav";

export default function NutritionLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <NutritionNav />
      {children}
    </div>
  );
}
