import { useRef, useState } from "react";
import type { UnitSystem } from "@/lib/units";
import { useUnsavedWarning } from "@/lib/unsaved";

/**
 * An editor's form, made from what is saved. It is made again when that or
 * the unit changes, unless it holds unsaved changes: those stay, in the unit
 * they were typed in, so use the `unit` this returns.
 */
export function useFormDraft<D>(make: (unit: UnitSystem) => D, saved: unknown, currentUnit: UnitSystem) {
  const version = JSON.stringify(saved);
  const [from, setFrom] = useState({ version, unit: currentUnit });
  const [draft, setDraft] = useState(() => make(currentUnit));
  const [dirty, setDirty] = useState(false);
  const submitted = useRef<D>(undefined);
  if (!dirty && (from.version !== version || from.unit !== currentUnit)) {
    setFrom({ version, unit: currentUnit });
    setDraft(make(currentUnit));
  }
  useUnsavedWarning(dirty);

  return {
    draft,
    setDraft,
    dirty,
    setDirty,
    unit: from.unit,
    /** Call when sending the form, then `saved` once it is stored: anything typed in between is still unsaved. */
    sending: () => void (submitted.current = draft),
    saved: () => {
      if (draft === submitted.current) setDirty(false);
    },
  };
}
