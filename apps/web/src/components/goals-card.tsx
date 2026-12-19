"use client";

import Link from "next/link";
import { GoalProgress } from "@/components/goal-progress";
import { Icon } from "@/components/icons";
import { ErrorText } from "@/components/ui";
import { useRememberedOpen } from "@/lib/collapsed";
import { useGoals } from "@/lib/goals";
import type { UnitSystem } from "@/lib/units";

const SHOWN = 4;

/** Goals card: the goals still in progress first, with a way to set one. `collapsible` lets it close to its header. */
export function GoalsCard({ unit, timeZone, collapsible = false }: { unit: UnitSystem; timeZone: string; collapsible?: boolean }) {
  const goals = useGoals();
  const [remembered, toggle] = useRememberedOpen("1stplate:goals-open");
  const open = !collapsible || remembered;
  const all = (goals.data ?? []).filter((g) => !g.abandonedAt);
  // Open goals first, keeping the order they were set in.
  const sorted = [...all.filter((g) => !g.achieved), ...all.filter((g) => g.achieved)];
  const reached = all.filter((g) => g.achieved).length;

  return (
    <section aria-label="Goals" className="min-w-0 rounded-xl border border-line bg-surface px-4 py-4 md:px-5.5 md:py-5">
      <div className={`flex items-center gap-2 ${open ? "mb-3" : ""}`}>
        {collapsible ? (
          <button type="button" aria-expanded={open} onClick={toggle} className="-my-1 flex min-h-8 flex-1 items-center gap-2 text-left">
            <Icon name="chevron" size={16} className={`shrink-0 text-muted transition-transform ${open ? "rotate-90" : ""}`} />
            <h2 className="text-base font-semibold">Goals</h2>
          </button>
        ) : (
          <>
            <Icon name="target" size={15} className="text-muted" />
            <h2 className="flex-1 text-base font-semibold">Goals</h2>
          </>
        )}
        {all.length > 0 && (
          <span className="font-mono text-xs text-muted">
            {reached} of {all.length} reached
          </span>
        )}
        <Link
          href="/profile/goals?add"
          className="-my-1 flex min-h-8 items-center gap-1 rounded-md px-2 text-xs font-semibold text-accent hover:bg-raised"
        >
          <Icon name="plus" size={14} strokeWidth={2} />
          Add
        </Link>
      </div>
      {open && (
        <>
          <ErrorText>{goals.isError && "Could not load goals."}</ErrorText>
          {goals.isPending && <p className="text-sm text-muted">Loading…</p>}
          {goals.data && all.length === 0 && (
            <p className="text-sm text-muted">
              Aim for a weight, body fat, a measurement such as waist or bicep, or a lift.{" "}
              <Link href="/profile/goals" className="font-medium text-accent hover:underline">
                Set a goal →
              </Link>
            </p>
          )}
          {sorted.length > 0 && (
            <>
              <ul className="grid gap-x-8 md:grid-cols-2">
                {sorted.slice(0, SHOWN).map((g) => (
                  <li key={g.id} className="border-t border-line py-3">
                    <GoalProgress goal={g} unit={unit} timeZone={timeZone} />
                  </li>
                ))}
              </ul>
              <Link href="/profile/goals" className="block border-t border-line pt-3 text-sm font-medium text-accent">
                {all.length > SHOWN ? `All ${all.length} goals →` : "Manage goals →"}
              </Link>
            </>
          )}
        </>
      )}
    </section>
  );
}
