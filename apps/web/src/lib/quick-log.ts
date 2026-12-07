import { useEffect, useRef } from "react";

/** What the dashboard's Log menu can open. */
export type QuickLog = "food" | "water" | "weight" | "mood";

const EVENT = "1stplate:quick-log";
const PENDING = "1stplate:quick-log";

/**
 * Asks the matching section to open its logging form. Kept until handled, so
 * it also works when the section is on the page being navigated to.
 */
export function requestLog(what: QuickLog) {
  try {
    sessionStorage.setItem(PENDING, what);
  } catch {
    // Without storage it still works on the current page.
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: what }));
}

/** Runs `open` when `what` is requested, now or on arrival from another page. */
export function useLogRequest(what: QuickLog, open: () => void) {
  const latest = useRef(open);
  useEffect(() => {
    latest.current = open;
  });
  useEffect(() => {
    // Clears the pending request; with storage blocked, only an event counts.
    const take = (fromEvent: boolean) => {
      try {
        if (sessionStorage.getItem(PENDING) !== what) return false;
        sessionStorage.removeItem(PENDING);
        return true;
      } catch {
        return fromEvent;
      }
    };
    if (take(false)) latest.current();
    const onEvent = (e: Event) => {
      if ((e as CustomEvent).detail === what && take(true)) latest.current();
    };
    window.addEventListener(EVENT, onEvent);
    return () => window.removeEventListener(EVENT, onEvent);
  }, [what]);
}

/** Brings a section into view once it has opened. */
export const reveal = (el: HTMLElement | null) =>
  requestAnimationFrame(() => el?.scrollIntoView({ behavior: "smooth", block: "center" }));
