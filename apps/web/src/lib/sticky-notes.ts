import { useCallback, useEffect, useRef, useState } from "react";
import { api, ok } from "@/lib/api";

type Unsaved = { note: string; timer?: ReturnType<typeof setTimeout>; busy: boolean };

/** Sticky notes by exercise, each saved a moment after typing stops, retrying on failure. The last thing typed wins. */
export function useStickyNotes(initial: Record<string, string>) {
  const [notes, setNotes] = useState(initial);
  const unsaved = useRef(new Map<string, Unsaved>());

  const retry = useRef<(id: string) => Promise<void>>(undefined);

  const save = useCallback(async (id: string) => {
    const entry = unsaved.current.get(id);
    if (!entry || entry.busy) return;
    clearTimeout(entry.timer);
    entry.busy = true;
    const { note } = entry;
    let wait = 0;
    try {
      await ok(api.exercises[":id"].note.$put({ param: { id }, json: { note: note.trim() || null } }));
      if (entry.note === note) return void unsaved.current.delete(id);
    } catch {
      wait = 5000;
    } finally {
      entry.busy = false;
    }
    entry.timer = setTimeout(() => void retry.current?.(id), wait);
  }, []);
  useEffect(() => {
    retry.current = save;
  }, [save]);

  const change = useCallback(
    (id: string, note: string) => {
      setNotes((s) => ({ ...s, [id]: note }));
      const entry = unsaved.current.get(id) ?? { note, busy: false };
      entry.note = note;
      clearTimeout(entry.timer);
      entry.timer = setTimeout(() => void save(id), 700);
      unsaved.current.set(id, entry);
    },
    [save],
  );

  /** Notes of newly added exercises; ones already here keep what is typed. */
  const add = useCallback((more: Record<string, string>) => setNotes((s) => ({ ...more, ...s })), []);

  useEffect(() => {
    const entries = unsaved.current;
    return () => {
      for (const id of [...entries.keys()]) void save(id);
    };
  }, [save]);

  return { notes, change, add };
}
