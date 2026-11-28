"use client";

import Link from "next/link";
import { type ReactNode, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Icon, type IconName } from "@/components/icons";

/** Where the shell keeps the mobile action: the last slot of the tab bar. */
export const MOBILE_ACTION_SLOT = "mobile-action";

const subscribe = () => () => {};

const base = "flex min-h-10 items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-on-accent hover:opacity-90 disabled:opacity-50";
/** In the tab bar: shaped like a tab, filled with the accent. */
export const tabAction =
  "flex min-h-12 min-w-16 flex-col items-center justify-center gap-1 rounded-xl bg-accent px-3 text-[0.625rem] font-semibold text-on-accent disabled:opacity-50";

/**
 * A page's main action. Desktop: in place (usually the page header). Phones:
 * in the tab bar, so it never covers the page.
 */
export function PrimaryAction({
  label,
  short,
  icon = "plus",
  href,
  onClick,
  disabled,
  mobile = true,
}: {
  label: ReactNode;
  /** One word for the tab bar, e.g. "Start". */
  short: string;
  icon?: IconName;
  href?: string;
  onClick?: () => void;
  disabled?: boolean;
  /** False when the shell already offers the same thing on phones (the resume bar). */
  mobile?: boolean;
}) {
  const slot = useSyncExternalStore(
    subscribe,
    () => document.getElementById(MOBILE_ACTION_SLOT),
    () => null,
  );
  const render = (className: string, text: ReactNode, size: number, aria?: string) =>
    href ? (
      <Link href={href} className={className} aria-label={aria}>
        <Icon name={icon} size={size} strokeWidth={2} />
        {text}
      </Link>
    ) : (
      <button type="button" onClick={onClick} disabled={disabled} className={className} aria-label={aria}>
        <Icon name={icon} size={size} strokeWidth={2} />
        {text}
      </button>
    );

  return (
    <>
      {render(`${base} hidden md:flex`, label, 16)}
      {mobile &&
        slot &&
        createPortal(render(tabAction, short, 22, typeof label === "string" ? label : undefined), slot)}
    </>
  );
}
