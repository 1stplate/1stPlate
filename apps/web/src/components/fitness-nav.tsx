"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const sections = [
  // Templates live on the Workout screen, so their pages count as Workout.
  { href: "/fitness/workout", label: "Workout", also: "/fitness/templates" },
  { href: "/fitness/programs", label: "Programs" },
  { href: "/fitness/strength", label: "Strength" },
  { href: "/fitness/exercises", label: "Exercises" },
  { href: "/fitness/history", label: "History" },
] as { href: string; label: string; also?: string }[];

/** The Fitness area's sections, as a segmented control. */
export function FitnessNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Fitness" className="grid grid-cols-5 gap-0.5 rounded-xl border border-line bg-surface p-[3px]">
      {sections.map((s) => {
        const active = pathname.startsWith(s.href) || (s.also !== undefined && pathname.startsWith(s.also));
        return (
          <Link
            key={s.href}
            href={s.href}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-9 items-center justify-center rounded-lg text-xs font-medium sm:text-[0.8125rem] ${
              active ? "bg-raised text-foreground" : "text-muted hover:text-foreground"
            }`}
          >
            {s.label}
          </Link>
        );
      })}
    </nav>
  );
}
