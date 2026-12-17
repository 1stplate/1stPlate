import { useState } from "react";
import { useProfile } from "@/lib/profile";

/** Whether sections start open, from the profile. Open until it loads. */
export const useSectionsOpen = () => useProfile().data?.sectionsOpen ?? true;

function read(key: string): boolean | undefined {
  try {
    const v = localStorage.getItem(key);
    // "1" is the older way of saying closed.
    return v === "open" ? true : v === "closed" || v === "1" ? false : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Open or closed state for a collapsible section, kept in localStorage under
 * `key` so it survives a reload. Until toggled, it follows the profile setting.
 */
/**
 * iOS: when a collapse shortens the page and the scroll position gets clamped,
 * the tab bar and floating buttons stay drawn at the old offset until the next
 * scroll. A 1px scroll and back makes them move.
 */
function refreshFixed() {
  const y = window.scrollY;
  if (y < 1) return;
  window.scrollTo(window.scrollX, y - 1);
  window.scrollTo(window.scrollX, y);
}

export function useRememberedOpen(key: string) {
  const fallback = useSectionsOpen();
  const [saved, setSaved] = useState(() => read(key));
  const open = saved ?? fallback;
  const toggle = () => {
    setSaved(!open);
    if (open) requestAnimationFrame(refreshFixed);
    try {
      localStorage.setItem(key, open ? "closed" : "open");
    } catch {
      // Storage is a convenience; the section still opens and closes without it.
    }
  };
  return [open, toggle] as const;
}
