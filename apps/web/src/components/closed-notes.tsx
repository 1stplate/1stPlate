"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

/**
 * Notes stay out of the way until there is something in them: an "Add notes"
 * link opens the field and puts the cursor in it.
 */
export function ClosedNotes({ filled, label = "Add notes", children }: { filled: boolean; label?: string; children: ReactNode }) {
  const [open, setOpen] = useState(filled);
  const box = useRef<HTMLDivElement>(null);
  const opened = useRef(false);
  useEffect(() => {
    if (!open || !opened.current) return;
    opened.current = false;
    box.current?.querySelector<HTMLElement>("textarea, input")?.focus();
  }, [open]);

  if (!open && !filled) {
    return (
      <button
        type="button"
        className="self-start text-sm text-muted hover:text-foreground"
        onClick={() => {
          opened.current = true;
          setOpen(true);
        }}
      >
        + {label}
      </button>
    );
  }
  return <div ref={box} className="flex flex-col gap-1">{children}</div>;
}
