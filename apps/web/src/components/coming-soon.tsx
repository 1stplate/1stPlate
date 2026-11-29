import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons";
import { DISCORD_URL } from "@/lib/links";

const ROADMAP_URL = "https://www.1stplate.com/roadmap";

/** Where an item sits on the roadmap. */
export type When = "now" | "next" | "later";
const WHEN_LABELS: Record<When, string> = { now: "In the works", next: "Next", later: "Later" };

export type Planned = { title: string; detail: string; when: When; pro?: boolean; preview: ReactNode };

/** Placeholder for features that are planned but not built yet, with an outline of each. */
export function ComingSoon({
  title,
  eyebrow = "Coming soon",
  icon,
  intro,
  planned,
  primary = { href: "/fitness/workout", label: "Go to Fitness" },
}: {
  title: string;
  eyebrow?: string;
  icon: IconName;
  intro: string;
  planned: Planned[];
  primary?: { href: string; label: string };
}) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 py-4 md:py-10">
      <div className="flex max-w-xl flex-col gap-7">
        <span className="flex size-14 items-center justify-center rounded-xl border border-line bg-surface text-accent">
          <Icon name={icon} size={26} strokeWidth={1.6} />
        </span>
        <div className="flex flex-col gap-3">
          <span className="label text-accent!">{eyebrow}</span>
          <h1 className="text-4xl font-semibold tracking-tight">{title}</h1>
          <p className="text-base leading-relaxed text-muted">{intro}</p>
        </div>
      </div>

      <section aria-label="What is planned" className="grid gap-4 sm:grid-cols-2">
        {planned.map((p) => (
          <article key={p.title} className="flex flex-col overflow-hidden rounded-xl border border-dashed border-line bg-surface">
            <div
              aria-hidden
              className="pointer-events-none flex h-56 select-none flex-col justify-center gap-2.5 overflow-hidden p-4 opacity-80 [mask-image:linear-gradient(to_bottom,black_70%,transparent)]"
            >
              {p.preview}
            </div>
            <div className="flex flex-1 flex-col gap-1.5 border-t border-dashed border-line p-4">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={`label text-[0.625rem]! ${p.when === "now" ? "text-accent!" : ""}`}>{WHEN_LABELS[p.when]}</span>
                {p.pro && <span className="label rounded bg-accent-soft px-1.5 py-0.5 text-[0.5625rem]! text-accent!">Pro</span>}
              </div>
              <h2 className="text-sm font-semibold">{p.title}</h2>
              <p className="text-sm text-muted">{p.detail}</p>
            </div>
          </article>
        ))}
      </section>

      <div className="flex flex-wrap gap-2.5">
        <Link
          href={primary.href}
          className="flex min-h-11 items-center rounded-lg bg-accent px-4.5 text-sm font-semibold text-on-accent hover:opacity-90"
        >
          {primary.label}
        </Link>
        <a href={ROADMAP_URL} className="flex min-h-11 items-center rounded-lg border border-line px-4.5 text-sm font-medium hover:bg-raised">
          Follow the roadmap
        </a>
        <a
          href={DISCORD_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-11 items-center rounded-lg border border-line px-4.5 text-sm font-medium hover:bg-raised"
        >
          Join the Discord
        </a>
      </div>
    </div>
  );
}
