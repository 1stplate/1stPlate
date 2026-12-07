"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { reveal, useLogRequest } from "@/lib/quick-log";
import { Icon } from "@/components/icons";
import { Button, ErrorText, Input } from "@/components/ui";
import { formatWater, toLitres, type UnitSystem, waterServings, waterUnit } from "@/lib/units";
import { useLogWater, useNutritionTarget, useRemoveWater, useWaterToday } from "@/lib/water";

/** Today's total against the target, with a bar. */
export function WaterProgress({ unit, total }: { unit: UnitSystem; total: number }) {
  const target = useNutritionTarget().data?.waterL ?? null;
  const fill = target ? Math.min(100, (total / target) * 100) : 0;
  return (
    <div className="flex flex-col gap-2">
      <span className="flex items-baseline gap-2">
        <span className="font-mono text-3xl font-medium tracking-tight">{formatWater(total, unit)}</span>
        <span className="text-sm text-muted">
          {target ? `of ${formatWater(target, unit)} ${waterUnit(unit)}` : waterUnit(unit)}
        </span>
      </span>
      {target !== null && (
        <span className="block h-1.5 w-full rounded-full bg-raised">
          <span className="block h-full rounded-full bg-accent transition-[width]" style={{ width: `${fill}%` }} />
        </span>
      )}
    </div>
  );
}

/** Nutrition page: today's water, quick adds, a custom amount, and today's drinks to undo. */
export function WaterCard({ unit, timeZone }: { unit: UnitSystem; timeZone: string }) {
  const water = useWaterToday();
  const log = useLogWater();
  const remove = useRemoveWater();
  const [custom, setCustom] = useState("");
  const [problem, setProblem] = useState<string>();
  const ref = useRef<HTMLElement>(null);
  useLogRequest("water", () => reveal(ref.current));
  const time = new Intl.DateTimeFormat(undefined, { timeZone, hour: "numeric", minute: "2-digit" });

  function addCustom(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(custom);
    const litres = n > 0 ? toLitres(n, unit) : 0;
    if (!(litres >= 0.01 && litres <= 5)) return setProblem(`Enter an amount in ${unit === "imperial" ? "fl oz" : "litres"}.`);
    setProblem(undefined);
    log.mutate(litres, { onSuccess: () => setCustom("") });
  }

  return (
    <section ref={ref} className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4 md:p-5">
      <div className="flex items-center gap-2 text-muted">
        <Icon name="water" size={15} />
        <h2 className="label flex-1">Water today</h2>
      </div>
      <WaterProgress unit={unit} total={water.total} />
      <div className="flex flex-wrap gap-2">
        {waterServings(unit).map((s) => (
          <Button key={s.label} type="button" variant="secondary" disabled={log.isPending} onClick={() => log.mutate(s.litres)}>
            + {s.label}
          </Button>
        ))}
        <form onSubmit={addCustom} className="flex gap-2">
          <Input
            inputMode="decimal"
            aria-label={`Other amount (${unit === "imperial" ? "fl oz" : "litres"})`}
            placeholder={unit === "imperial" ? "oz" : "L"}
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            className="w-20!"
          />
          <Button type="submit" variant="secondary" disabled={log.isPending || !custom.trim()}>
            Add
          </Button>
        </form>
      </div>
      <ErrorText>
        {problem || ((log.isError || remove.isError) && "Could not save. Try again.") || (water.isError && "Could not load water.")}
      </ErrorText>
      {(water.data?.length ?? 0) > 0 && (
        <ul className="divide-y divide-line border-t border-line">
          {water.data!.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="font-mono">
                {formatWater(d.value, unit)} {waterUnit(unit)}
              </span>
              <span className="flex items-center gap-2 text-muted">
                {time.format(new Date(d.recordedAt))}
                <button
                  type="button"
                  aria-label="Remove"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(d.id)}
                  className="flex size-8 items-center justify-center rounded-md hover:bg-raised hover:text-foreground"
                >
                  <Icon name="close" size={14} />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Dashboard tile: today's water against the target, with a one-tap glass. */
export function WaterTile({ unit, className = "" }: { unit: UnitSystem; className?: string }) {
  const water = useWaterToday();
  const log = useLogWater();
  const [glass] = waterServings(unit);
  return (
    <div className={`flex flex-col gap-3.5 rounded-xl border border-line bg-surface p-4 md:p-4.5 ${className}`}>
      <div className="flex items-center gap-2 text-muted">
        <Icon name="water" size={15} />
        <Link href="/nutrition" className="label flex-1 hover:text-foreground">
          Water
        </Link>
        <button
          type="button"
          onClick={() => log.mutate(glass.litres)}
          disabled={log.isPending || !water.data}
          className="-my-1 flex min-h-8 items-center gap-1 rounded-md px-2 text-xs font-semibold text-accent hover:bg-raised disabled:opacity-50"
        >
          <Icon name="plus" size={14} strokeWidth={2} />
          {glass.label}
        </button>
      </div>
      {water.isPending ? <span className="text-sm text-muted">Loading…</span> : <WaterProgress unit={unit} total={water.total} />}
      <ErrorText>{(log.isError && "Could not save. Try again.") || (water.isError && "Could not load water.")}</ErrorText>
    </div>
  );
}
