"use client";

import { type ChangeEvent, type KeyboardEvent, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { Textarea } from "@/components/ui";
import { useDragSort } from "@/lib/drag-sort";
import { MAX_STEPS, splitStep } from "@/lib/steps";

export type Step = { key: string; text: string };

export const newStep = (text = ""): Step => ({ key: crypto.randomUUID(), text });

/** A recipe's steps, one row each. Enter starts the next step; a pasted list becomes one row per line. */
export function RecipeSteps({ steps, onChange }: { steps: Step[]; onChange: (steps: Step[]) => void }) {
  const [open, setOpen] = useState(true);
  const written = steps.filter((s) => s.text.trim()).length;
  const fields = useRef(new Map<string, HTMLTextAreaElement>());
  /** Where the cursor goes once the rows have changed. */
  const cursor = useRef<{ key: string; at: number } | null>(null);
  useLayoutEffect(() => {
    if (!cursor.current) return;
    const { key, at } = cursor.current;
    cursor.current = null;
    const field = fields.current.get(key);
    field?.focus();
    field?.setSelectionRange(at, at);
  }, [steps]);

  function move(from: number, to: number) {
    if (to < 0 || to >= steps.length) return;
    const next = [...steps];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  }
  const sort = useDragSort(move, 0);

  function edit(index: number, e: ChangeEvent<HTMLTextAreaElement>) {
    const { value, selectionEnd } = e.target;
    const [first, ...rest] = splitStep(value);
    const rows = [{ ...steps[index], text: first }, ...rest.map((text) => newStep(text))];
    if (/\n/.test(value)) {
      const last = rows[rows.length - 1];
      cursor.current = { key: last.key, at: Math.max(0, last.text.length - (value.length - selectionEnd)) };
    }
    onChange(steps.toSpliced(index, 1, ...rows));
  }

  /** Backspace at the start of a step joins it to the one above. */
  function join(index: number, e: KeyboardEvent<HTMLTextAreaElement>) {
    const { selectionStart, selectionEnd } = e.currentTarget;
    if (e.key !== "Backspace" || e.nativeEvent.isComposing || index === 0 || selectionStart !== 0 || selectionEnd !== 0) return;
    e.preventDefault();
    const above = steps[index - 1];
    const start = above.text && steps[index].text ? `${above.text.trimEnd()} ` : above.text;
    cursor.current = { key: above.key, at: start.length };
    onChange(steps.toSpliced(index - 1, 2, { ...above, text: start + steps[index].text }));
  }

  function add() {
    const step = newStep();
    cursor.current = { key: step.key, at: 0 };
    onChange([...steps, step]);
  }

  return (
    <section aria-label="Steps" className="flex flex-col gap-3">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="-my-2 flex min-h-9 items-center gap-1.5 text-left">
        <Icon name="chevron" size={14} className={`shrink-0 text-muted transition-transform ${open ? "rotate-90" : ""}`} />
        <h2 className="label">Steps (optional)</h2>
        {!open && written > 0 && <span className="text-sm text-muted">· {written}</span>}
      </button>
      {open && steps.length > 0 && (
        <div className="rounded-xl border border-line bg-surface">
          <ol {...sort.list}>
            {steps.map((step, i) => (
              <li
                key={step.key}
                {...sort.item(i)}
                className="flex items-start gap-2 border-line bg-surface px-3 py-2 not-first:border-t first:rounded-t-xl last:rounded-b-xl data-dragging:shadow-lg"
              >
                <button
                  type="button"
                  {...sort.handle(i)}
                  title="Drag to move"
                  aria-label={`Move step ${i + 1}, with the up and down arrow keys`}
                  onKeyDown={(e) => {
                    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                    e.preventDefault();
                    move(i, e.key === "ArrowUp" ? i - 1 : i + 1);
                  }}
                  className="flex h-10 shrink-0 select-none items-center gap-1 rounded-md px-1 text-muted hover:bg-raised hover:text-foreground"
                >
                  <Icon name="grip" size={18} />
                  <span className="min-w-5 text-right font-mono text-sm">{i + 1}</span>
                </button>
                <Textarea
                  ref={(el) => {
                    if (el) fields.current.set(step.key, el);
                    return () => {
                      fields.current.delete(step.key);
                    };
                  }}
                  rows={1}
                  aria-label={`Step ${i + 1}`}
                  placeholder={i === 0 ? "e.g. Soak the oats overnight" : "Next step"}
                  value={step.text}
                  onChange={(e) => edit(i, e)}
                  onKeyDown={(e) => join(i, e)}
                  className="field-sizing-content min-w-0 flex-1 resize-none"
                />
                <button
                  type="button"
                  aria-label={`Remove step ${i + 1}`}
                  onClick={() => onChange(steps.filter((s) => s.key !== step.key))}
                  className="flex h-10 w-8 shrink-0 items-center justify-center rounded-md text-danger hover:bg-danger-soft"
                >
                  <Icon name="close" size={16} />
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}
      {open && steps.length < MAX_STEPS && (
        <button type="button" onClick={add} className="flex items-center gap-1 self-start text-sm font-medium text-accent">
          <Icon name="plus" size={15} strokeWidth={2} />
          Add step
        </button>
      )}
    </section>
  );
}
