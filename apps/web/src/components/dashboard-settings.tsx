"use client";

import { ErrorText } from "@/components/ui";
import { WIDGETS, type WidgetId, useSaveDashboard } from "@/lib/dashboard";

/** Profile section: turn dashboard widgets on and off. Each switch saves straight away. */
export function DashboardSettings({ hidden }: { hidden: string[] }) {
  const save = useSaveDashboard();
  const off = new Set(hidden);
  const allOn = WIDGETS.every((w) => !off.has(w.id));

  function toggle(id: WidgetId) {
    const next = new Set(off);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    save.mutate(WIDGETS.map((w) => w.id).filter((w) => next.has(w)));
  }

  return (
    <section id="dashboard" className="flex scroll-mt-6 flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="label">Dashboard</h2>
          <p className="text-sm text-muted">Choose what your dashboard shows.</p>
        </div>
        {!allOn && (
          <button
            type="button"
            onClick={() => save.mutate([])}
            className="-my-1 flex min-h-9 shrink-0 items-center rounded-md px-3 text-sm font-semibold text-accent hover:bg-raised"
          >
            Show all
          </button>
        )}
      </div>
      <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
        {WIDGETS.map((w) => {
          const on = !off.has(w.id);
          return (
            <li key={w.id}>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                onClick={() => toggle(w.id)}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-raised"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm font-semibold">{w.name}</span>
                  <span className="truncate text-xs text-muted">{w.note}</span>
                </span>
                <span
                  aria-hidden="true"
                  className={`relative h-6 w-10 shrink-0 rounded-full border transition-colors ${
                    on ? "border-accent bg-accent" : "border-line bg-raised"
                  }`}
                >
                  <span
                    className={`absolute top-0.5 size-4.5 rounded-full shadow-sm transition-transform ${
                      on ? "translate-x-4.5 bg-on-accent" : "translate-x-0.5 bg-muted"
                    }`}
                  />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <ErrorText>{save.isError && "Could not save. Try again."}</ErrorText>
    </section>
  );
}
