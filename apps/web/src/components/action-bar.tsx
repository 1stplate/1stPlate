"use client";

import { type ReactNode, useEffect, useRef } from "react";

/**
 * A page's Save and Delete buttons, stuck above the tab bar. Keep labels to a
 * word or so: four must fit one row on a phone. Publishes its
 * height as `--action-bar-h` so floating buttons (Resume) can sit above it.
 */
export function ActionBar({ children }: { children: ReactNode }) {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const root = document.documentElement;
    const set = () => root.style.setProperty("--action-bar-h", `${el.offsetHeight}px`);
    set();
    const watch = new ResizeObserver(set);
    watch.observe(el);
    return () => {
      watch.disconnect();
      root.style.removeProperty("--action-bar-h");
    };
  }, []);
  return (
    <div ref={bar} data-action-bar className="bleed sticky bottom-(--tabbar-h) flex flex-wrap items-center gap-2 py-3 [&_button]:min-h-10 max-md:[&_button]:px-3 before:border-t before:border-line">
      {children}
    </div>
  );
}
