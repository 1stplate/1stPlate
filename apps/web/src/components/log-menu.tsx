"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon, type IconName } from "@/components/icons";
import { type QuickLog, requestLog } from "@/lib/quick-log";

const base = "flex min-h-10 items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-on-accent hover:opacity-90";
/** Phones: the same floating spot as other pages' main button. */
const floating =
  "fixed right-4 bottom-[calc(var(--tabbar-h)+1rem)] z-30 flex size-14 items-center justify-center rounded-full bg-accent text-on-accent shadow-lg shadow-black/30 active:scale-95 md:hidden";

type Item = { label: string; icon: IconName; href?: string; log?: QuickLog };

/**
 * Dashboard's main button: pick what to log. Weight and mood open on the dashboard's tiles;
 * with those tiles turned off they go to the profile and Readiness pages instead.
 */
export function LogMenu({
  workoutInProgress,
  weightOnPage = true,
  moodOnPage = true,
}: {
  workoutInProgress: boolean;
  weightOnPage?: boolean;
  moodOnPage?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const items: Item[] = [
    { label: workoutInProgress ? "Resume workout" : "Workout", icon: "fitness", href: "/fitness/workout" },
    { label: "Food", icon: "nutrition", href: "/nutrition", log: "food" },
    { label: "Water", icon: "water", href: "/nutrition", log: "water" },
    weightOnPage ? { label: "Weight", icon: "weight", log: "weight" } : { label: "Weight", icon: "weight", href: "/profile" },
    moodOnPage ? { label: "Mood", icon: "readiness", log: "mood" } : { label: "Mood", icon: "readiness", href: "/readiness" },
    { label: "Sleep", icon: "moon", href: "/readiness/sleep" },
    { label: "Progress photo", icon: "camera", href: "/profile/photos" },
  ];

  function pick(item: Item) {
    setOpen(false);
    if (item.log) requestLog(item.log);
    if (item.href) router.push(item.href);
  }

  return (
    <div className="relative">
      <button type="button" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen(!open)} className={`${base} hidden md:flex`}>
        <Icon name="plus" size={16} strokeWidth={2} />
        Log
      </button>
      <button type="button" aria-expanded={open} aria-haspopup="menu" aria-label="Log" onClick={() => setOpen(!open)} className={floating} data-floating>
        <Icon name={open ? "close" : "plus"} size={26} strokeWidth={2} />
      </button>
      {open && (
        <>
          <button type="button" aria-label="Close" tabIndex={-1} onClick={() => setOpen(false)} className="fixed inset-0 z-30 cursor-default" />
          <ul
            role="menu"
            className="fixed right-4 bottom-[calc(var(--tabbar-h)+5.5rem)] z-40 flex w-56 flex-col rounded-xl border border-line bg-surface p-1.5 shadow-lg shadow-black/30 md:absolute md:top-full md:right-0 md:bottom-auto md:mt-2"
          >
            {items.map((item) => (
              <li key={item.label} role="none">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => pick(item)}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium hover:bg-raised"
                >
                  <Icon name={item.icon} size={17} className="text-accent" />
                  {item.label}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
