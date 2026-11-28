import Link from "next/link";
import { Icon, type IconName } from "@/components/icons";
import { DISCORD_URL } from "@/lib/links";

const ROADMAP_URL = "https://github.com/1stplate/1stplate/blob/main/docs/roadmap.md";

/** Placeholder for an area that is planned but not built yet. */
export function ComingSoon({
  title,
  icon,
  intro,
  planned,
}: {
  title: string;
  icon: IconName;
  intro: string;
  planned: { title: string; detail: string }[];
}) {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-7 py-4 md:py-12">
      <span className="flex size-14 items-center justify-center rounded-xl border border-line bg-surface text-accent">
        <Icon name={icon} size={26} strokeWidth={1.6} />
      </span>
      <div className="flex flex-col gap-3">
        <span className="label text-accent!">Coming soon</span>
        <h1 className="text-4xl font-semibold tracking-tight">{title}</h1>
        <p className="text-base leading-relaxed text-muted">{intro}</p>
      </div>

      <section className="rounded-xl border border-line bg-surface px-5 py-2">
        <h2 className="label py-3">What is planned</h2>
        <ol>
          {planned.map((p, i) => (
            <li key={p.title} className="grid grid-cols-[1.75rem_1fr] gap-3 border-t border-line py-3">
              <span className="pt-px font-mono text-xs text-muted">{String(i + 1).padStart(2, "0")}</span>
              <span className="flex flex-col gap-0.5">
                <span className="text-sm font-semibold">{p.title}</span>
                <span className="text-sm text-muted">{p.detail}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      <div className="flex flex-wrap gap-2.5">
        <Link
          href="/fitness/workout"
          className="flex min-h-11 items-center rounded-lg bg-accent px-4.5 text-sm font-semibold text-on-accent hover:opacity-90"
        >
          Go to Fitness
        </Link>
        <a
          href={ROADMAP_URL}
          className="flex min-h-11 items-center rounded-lg border border-line px-4.5 text-sm font-medium hover:bg-raised"
        >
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
