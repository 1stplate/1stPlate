"use client";

import Link from "next/link";
import { Icon } from "@/components/icons";
import { formatKcal, totals, useBurned, useFoodLog } from "@/lib/food";
import { resolveTarget } from "@/lib/nutrition";
import { useNutritionTarget } from "@/lib/water";

/** Dashboard: calories eaten today against the target, which grows with calories burned in workouts. */
export function CaloriesTile({ today, className = "" }: { today: string; className?: string }) {
  const log = useFoodLog(today);
  const burned = useBurned(today).data?.kcal ?? 0;
  const target = useNutritionTarget().data;
  const base = target ? resolveTarget(target).kcal : null;
  const goal = base === null ? null : base + burned;
  const eaten = totals(log.data ?? []).kcal;
  const over = goal !== null && eaten > goal;

  return (
    <Link href="/nutrition" className={`flex flex-col gap-3.5 rounded-xl border border-line bg-surface p-4 hover:bg-raised md:p-4.5 ${className}`}>
      <span className="flex items-center gap-2 text-muted">
        <Icon name="nutrition" size={15} />
        <span className="label">Calories · today</span>
      </span>
      <span className="flex items-baseline gap-2">
        <span className="font-mono text-3xl font-medium tracking-tight">{formatKcal(eaten)}</span>
        <span className="text-sm text-muted">{goal ? `of ${formatKcal(goal)} kcal` : "kcal"}</span>
      </span>
      {goal !== null && (
        <span className="block h-1.5 w-full rounded-full bg-raised">
          <span className={`block h-full rounded-full ${over ? "bg-danger" : "bg-accent"}`} style={{ width: `${Math.min(100, (eaten / goal) * 100)}%` }} />
        </span>
      )}
      <span className="font-mono text-xs text-muted">
        {burned > 0 ? `${formatKcal(burned)} burned in workouts` : "Nothing burned in workouts yet"}
      </span>
    </Link>
  );
}
