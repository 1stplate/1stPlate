"use client";

import { Icon } from "@/components/icons";
import { formatKcal, useExpenditure } from "@/lib/food";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Nutrition: calories a day to hold your weight, from recent food and weigh-ins. */
export function ExpenditureCard({ calorieTarget }: { calorieTarget: number | null }) {
  const balance = useExpenditure();
  const e = balance.data?.expenditure;

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 md:p-5">
      <div className="flex items-center gap-2 text-muted">
        <Icon name="spark" size={15} />
        <h2 className="label flex-1">Expenditure</h2>
      </div>
      {balance.isPending ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : balance.isError || !e ? (
        <p className="text-sm text-danger">Could not work out your expenditure.</p>
      ) : e.kcal === null ? (
        <p className="text-sm text-muted">
          Shows what you burn in a day, from the last 4 weeks of food and weigh-ins. It needs{" "}
          {[
            e.moreFoodDays > 0 && `food logged on ${plural(e.moreFoodDays, "more day", "more days")}`,
            e.moreWeighIns > 0 && plural(e.moreWeighIns, "more weigh-in", "more weigh-ins"),
            e.moreWeighIns === 0 && e.moreSpanDays > 0 && `weigh-ins over ${plural(e.moreSpanDays, "more day", "more days")}`,
          ]
            .filter(Boolean)
            .join(" and ")}
          .
        </p>
      ) : (
        <>
          <span className="flex items-baseline gap-2">
            <span className="font-mono text-3xl font-medium tracking-tight">{formatKcal(e.kcal)}</span>
            <span className="text-sm text-muted">kcal a day</span>
          </span>
          <p className="text-sm text-muted">
            What you&apos;d eat to hold your weight, from {plural(e.foodDays, "day", "days")} of food and{" "}
            {plural(e.weighIns, "weigh-in", "weigh-ins")} in the last 4 weeks.
            {calorieTarget !== null && Math.abs(calorieTarget - e.kcal) >= 10 && (
              <>
                {" "}
                Your target is {formatKcal(Math.abs(calorieTarget - e.kcal))} {calorieTarget < e.kcal ? "below" : "above"} it.
              </>
            )}
          </p>
        </>
      )}
    </section>
  );
}
