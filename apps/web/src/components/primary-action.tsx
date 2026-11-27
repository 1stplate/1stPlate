"use client";

import Link from "next/link";
import { type ReactNode, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Icon, type IconName } from "@/components/icons";

/** Where the shell keeps the mobile action, just above the resume bar and tab bar. */
export const MOBILE_ACTION_SLOT = "mobile-action";

const subscribe = () => () => {};

const base = "flex min-h-10 items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-on-accent hover:opacity-90 disabled:opacity-50";

/**
 * A page's main action. Desktop: in place (usually the page header). Phones:
 * full width at the bottom of the screen, within thumb reach.
 */
export function PrimaryAction({
  label,
  icon = "plus",
  href,
  onClick,
  disabled,
  mobile = true,
}: {
  label: ReactNode;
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
  const render = (className: string) =>
    href ? (
      <Link href={href} className={`${base} ${className}`}>
        <Icon name={icon} size={16} strokeWidth={2} />
        {label}
      </Link>
    ) : (
      <button type="button" onClick={onClick} disabled={disabled} className={`${base} ${className}`}>
        <Icon name={icon} size={16} strokeWidth={2} />
        {label}
      </button>
    );

  return (
    <>
      {render("hidden md:flex")}
      {mobile && slot && createPortal(render("mx-3 mb-2 min-h-12 md:hidden"), slot)}
    </>
  );
}
