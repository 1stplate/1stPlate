"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons";

const base = "flex min-h-10 items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-on-accent hover:opacity-90 disabled:opacity-50";
/** Phones: a round button floating above the tab bar, bottom right, so the tab bar never changes shape. */
const floating =
  "fixed right-4 bottom-[calc(var(--tabbar-h)+1rem)] z-30 flex size-14 items-center justify-center rounded-full bg-accent text-on-accent shadow-lg shadow-black/30 active:scale-95 disabled:opacity-50 md:hidden";

/** A page's main action. Desktop: in place (usually the page header). Phones: a floating button. */
export function PrimaryAction({
  label,
  icon = "plus",
  href,
  onClick,
  disabled,
  mobile = true,
}: {
  /** Also the floating button's accessible name. */
  label: string;
  icon?: IconName;
  href?: string;
  onClick?: () => void;
  disabled?: boolean;
  /** False when the shell already offers the same thing on phones (the resume button). */
  mobile?: boolean;
}) {
  const render = (className: string, text: ReactNode, size: number, aria?: string, floats?: boolean) =>
    href ? (
      <Link href={href} className={className} aria-label={aria} data-floating={floats || undefined}>
        <Icon name={icon} size={size} strokeWidth={2} />
        {text}
      </Link>
    ) : (
      <button type="button" onClick={onClick} disabled={disabled} className={className} aria-label={aria} data-floating={floats || undefined}>
        <Icon name={icon} size={size} strokeWidth={2} />
        {text}
      </button>
    );

  return (
    <>
      {render(`${base} hidden md:flex`, label, 16)}
      {mobile && render(floating, null, 26, label, true)}
    </>
  );
}
