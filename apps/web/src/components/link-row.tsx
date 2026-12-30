import Link from "next/link";
import { Icon } from "@/components/icons";

/** A row in a list that leads to its own page, with a line of what's there now. */
export function LinkRow({ href, title, detail }: { href: string; title: string; detail: string }) {
  return (
    <Link href={href} className="flex items-center gap-3 px-4 py-3.5 hover:bg-raised">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-semibold">{title}</span>
        <span className="truncate font-mono text-xs text-muted">{detail}</span>
      </span>
      <Icon name="chevron" size={16} className="shrink-0 text-muted" />
    </Link>
  );
}
