"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Section = { href: string; label: string; also?: string; exact?: boolean };

const fitness: Section[] = [
  // Templates live on the Workout screen, so their pages count as Workout.
  { href: "/fitness/workout", label: "Workout", also: "/fitness/templates" },
  { href: "/fitness/programs", label: "Programs" },
  { href: "/fitness/strength", label: "Strength" },
  { href: "/fitness/exercises", label: "Exercises" },
  { href: "/fitness/history", label: "History" },
];

const coach: Section[] = [
  { href: "/coach", label: "AI", exact: true },
  { href: "/coach/people", label: "People" },
];

const nutrition: Section[] = [
  { href: "/nutrition", label: "Diary", exact: true },
  { href: "/nutrition/recipes", label: "Recipes" },
  { href: "/nutrition/foods", label: "Foods" },
];

/** An area's sections, as a segmented control. */
function SectionNav({ label, sections }: { label: string; sections: Section[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="grid auto-cols-fr grid-flow-col gap-0.5 rounded-xl border border-line bg-surface p-[3px]">
      {sections.map((s) => {
        const active = s.exact ? pathname === s.href : pathname.startsWith(s.href) || (s.also !== undefined && pathname.startsWith(s.also));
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

export const FitnessNav = () => <SectionNav label="Fitness" sections={fitness} />;
export const CoachNav = () => <SectionNav label="Coach" sections={coach} />;
export const NutritionNav = () => <SectionNav label="Nutrition" sections={nutrition} />;
