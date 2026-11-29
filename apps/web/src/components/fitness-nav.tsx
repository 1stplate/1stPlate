"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const sections = [
  { href: "/fitness/workout", label: "Workout" },
  { href: "/fitness/routines", label: "Routines" },
  { href: "/fitness/strength", label: "Strength" },
  { href: "/fitness/exercises", label: "Exercises" },
  { href: "/fitness/history", label: "History" },
] as const;

/** The Fitness area's sections, as a segmented control. */
export function FitnessNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Fitness" className="grid grid-cols-5 gap-0.5 rounded-xl border border-line bg-surface p-[3px]">
      {sections.map((s) => {
        const active = pathname.startsWith(s.href);
        return (
          <Link
            key={s.href}
            href={s.href}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-9 items-center justify-center rounded-lg text-[0.8125rem] font-medium ${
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

/** Link to what's planned for Fitness, left off that page itself. */
export function FitnessSoonLink() {
  const pathname = usePathname();
  if (pathname.startsWith("/fitness/soon")) return null;
  return (
    <Link href="/fitness/soon" className="text-sm font-medium text-accent">
      Coming to Fitness →
    </Link>
  );
}
