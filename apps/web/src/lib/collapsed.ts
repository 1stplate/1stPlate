import { useState } from "react";

/**
 * Open or closed state for a collapsible section, kept in localStorage under
 * `key` so it survives a reload. Sections start open.
 */
export function useRememberedOpen(key: string) {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(key) !== "1";
    } catch {
      return true;
    }
  });
  const toggle = () => {
    const next = !open;
    setOpen(next);
    try {
      if (next) localStorage.removeItem(key);
      else localStorage.setItem(key, "1");
    } catch {
      // Storage is a convenience; the section still opens and closes without it.
    }
  };
  return [open, toggle] as const;
}
