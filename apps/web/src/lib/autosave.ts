import { useCallback, useEffect, useRef, useState } from "react";

export type SaveStatus = "saved" | "saving" | "error";

/**
 * Saves the latest value a moment after it changes, one request at a time,
 * retrying on failure, and right away when the page is left. `send` returns
 * what the server now has. `flush` saves now and resolves once the server has
 * everything; `stop` drops anything unsaved for good.
 */
export function useAutosave<T>(send: (value: T) => Promise<T>) {
  const [status, setStatus] = useState<SaveStatus>("saved");
  const latest = useRef<T | null>(null);
  const sent = useRef<string>("");
  const queue = useRef<Promise<void>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const retry = useRef<() => void>(undefined);
  const stopped = useRef(false);

  const flush = useCallback((): Promise<void> => {
    clearTimeout(timer.current);
    const run = queue.current.then(async () => {
      const value = latest.current;
      const json = JSON.stringify(value);
      if (!value || stopped.current) return;
      if (json === sent.current) return setStatus("saved");
      setStatus("saving");
      try {
        sent.current = JSON.stringify(await send(value));
        setStatus(JSON.stringify(latest.current) === json ? "saved" : "saving");
      } catch (err) {
        if (stopped.current) return;
        setStatus("error");
        clearTimeout(timer.current);
        timer.current = setTimeout(() => retry.current?.(), 5000);
        throw err;
      }
    });
    queue.current = run.catch(() => {});
    return run;
  }, [send]);

  useEffect(() => {
    retry.current = () => void flush().catch(() => {});
  }, [flush]);

  const schedule = useCallback(
    (value: T) => {
      if (stopped.current) return;
      latest.current = value;
      if (JSON.stringify(value) === sent.current) return;
      setStatus((s) => (s === "error" ? s : "saving"));
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush().catch(() => {}), 700);
    },
    [flush],
  );

  /** Records what the server has, so the same value isn't sent back. */
  const synced = useCallback((value: T) => {
    sent.current = JSON.stringify(value);
  }, []);

  const stop = useCallback(() => {
    stopped.current = true;
    clearTimeout(timer.current);
  }, []);

  // Leaving the screen, closing the tab or switching apps doesn't wait for the timer.
  useEffect(() => {
    const now = () => void flush().catch(() => {});
    const hidden = () => document.visibilityState === "hidden" && now();
    window.addEventListener("pagehide", now);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("pagehide", now);
      document.removeEventListener("visibilitychange", hidden);
      now();
    };
  }, [flush]);

  return { status, schedule, flush, synced, stop };
}
