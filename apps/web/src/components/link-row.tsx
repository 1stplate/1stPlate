import Link from "next/link";
import { Icon } from "@/components/icons";

/** A card that leads to its own page, with a line of what's there now. */
export function LinkRow({ href, title, detail }: { href: string; title: string; detail: string }) {
  return (
    <Link href={href} className="flex items-center gap-3 rounded-xl border border-line bg-surface p-4 hover:bg-raised">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-semibold">{title}</span>
        <span className="truncate font-mono text-xs text-muted">{detail}</span>
      </span>
      <Icon name="chevron" size={16} className="text-muted" />
    </Link>
  );
}
