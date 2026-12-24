"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { Icon, type IconName } from "@/components/icons";
import { Logo } from "@/components/logo";
import { ROADMAP_URL } from "@/lib/links";
import { PENDING_INVITE_KEY } from "@/lib/people";
import { useApplyPendingTimezone, useProfile } from "@/lib/profile";
import { syncDevice } from "@/lib/push";
import { useDueCount } from "@/lib/routines";
import { applyTheme } from "@/lib/theme";
import { formatDuration } from "@/lib/units";
import { useCurrentWorkout, useNow } from "@/lib/workouts";

type Area = { href: string; match: string; label: string; icon: IconName };

/** The areas of the app. Fitness opens on the workout screen. */
const areas: Area[] = [
  { href: "/dashboard", match: "/dashboard", label: "Dashboard", icon: "dashboard" },
  { href: "/fitness/workout", match: "/fitness", label: "Fitness", icon: "fitness" },
  { href: "/nutrition", match: "/nutrition", label: "Nutrition", icon: "nutrition" },
  { href: "/readiness", match: "/readiness", label: "Readiness", icon: "readiness" },
  { href: "/coach", match: "/coach", label: "Coach", icon: "chat" },
  { href: "/profile", match: "/profile", label: "Profile", icon: "profile" },
];

export function AppShell({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={queryClient}>
      <Shell>{children}</Shell>
    </QueryClientProvider>
  );
}

/** Back to an invite opened before signing in or up. */
function usePendingInvite() {
  const router = useRouter();
  useEffect(() => {
    const token = localStorage.getItem(PENDING_INVITE_KEY);
    if (!token) return;
    localStorage.removeItem(PENDING_INVITE_KEY);
    router.push(`/invite#${token}`);
  }, [router]);
}

function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const onLogger = pathname.startsWith("/fitness/workout");
  const { theme, glassScene } = useProfile().data ?? {};
  // Routines due now or past due, shown on the Dashboard tab.
  const due = useDueCount();
  const badge = (area: Area) => (area.href === "/dashboard" && due > 0 ? due : 0);
  useApplyPendingTimezone();
  useTypingFlag();
  usePendingInvite();
  // Keep this device's push address current, so reminders keep arriving.
  useEffect(() => void syncDevice().catch(() => {}), []);
  useEffect(() => {
    if (theme && glassScene) applyTheme(theme, glassScene);
  }, [theme, glassScene]);

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-(--sidebar-w) flex-col gap-6 border-r border-line bg-surface px-3.5 py-5 md:flex">
        <Link href="/dashboard" className="px-2 py-1">
          <Logo />
        </Link>
        <nav aria-label="Main" className="flex flex-col gap-0.5">
          {areas.map((area) => {
            const active = pathname.startsWith(area.match);
            return (
              <Link
                key={area.href}
                href={area.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-10 items-center gap-3 rounded-lg px-2.5 text-sm font-medium ${
                  active ? "bg-raised text-foreground" : "text-muted hover:text-foreground"
                }`}
              >
                <Icon name={area.icon} size={18} className={active ? "text-accent" : undefined} />
                <span className="flex-1">{area.label}</span>
                {badge(area) > 0 && <DueBadge count={badge(area)} />}
              </Link>
            );
          })}
        </nav>
        <div className="flex-1" />
        {!onLogger && <ResumeCard />}
        {/* Leaves the app, so it sits apart at the bottom with an arrow. */}
        <a
          href={ROADMAP_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="-mt-2 flex min-h-10 items-center gap-3 rounded-lg border-t border-line px-2.5 pt-2 text-sm font-medium text-muted hover:text-foreground"
        >
          <Icon name="map" size={18} />
          <span className="flex-1">Roadmap</span>
          <Icon name="external" size={14} />
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      </aside>

      <main className="flex w-full flex-1 flex-col overflow-x-clip md:pl-(--sidebar-w)">
        <div className={`mx-auto w-full max-w-5xl flex-1 px-4 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(var(--tabbar-h)+6rem)] md:px-8 md:pt-8 md:pb-12`}>
          {children}
        </div>
      </main>

      {/* Installed on a phone the page runs under the status bar; keep that strip opaque. */}
      <div aria-hidden className="fixed inset-x-0 top-0 z-40 h-[env(safe-area-inset-top)] bg-background md:hidden" />

      {!onLogger && <ResumeButton />}
      <div data-floating className="fixed inset-x-0 bottom-0 z-30 md:hidden">
        <nav
          aria-label="Main"
          className="flex items-center gap-1 border-t border-line bg-surface px-1.5 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))]"
        >
          {areas.map((area) => {
            const active = pathname.startsWith(area.match);
            return (
              <Link
                key={area.href}
                href={area.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[0.625rem] font-medium ${
                  active ? "text-accent" : "text-muted"
                }`}
              >
                <span className="relative">
                  <Icon name={area.icon} size={22} />
                  {badge(area) > 0 && <DueBadge count={badge(area)} className="absolute -top-1.5 -right-2.5" />}
                </span>
                {area.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </>
  );
}

/** Fields that bring up the on-screen keyboard. */
const TYPING =
  'input:not([type="checkbox"],[type="radio"],[type="button"],[type="submit"],[type="reset"],[type="range"],[type="color"],[type="file"]), textarea, [contenteditable=""], [contenteditable="true"]';

/**
 * Sets `data-typing` on <html> while a text field has focus, so the CSS can
 * move the tab bar and floating buttons out of the keyboard's way on phones.
 */
function useTypingFlag() {
  useEffect(() => {
    const root = document.documentElement;
    const typing = () => !!document.activeElement?.matches(TYPING);
    // Moving from one field to the next blurs first; check once focus settles.
    const update = () =>
      setTimeout(() => {
        if (typing()) root.dataset.typing = "";
        else delete root.dataset.typing;
      });
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", update);
    // iOS can leave fixed elements where the keyboard pushed them after it closes.
    // Once the visible area is full height again, a 1px scroll and back puts them right.
    const vv = window.visualViewport;
    const settle = () => {
      if (!vv || typing() || vv.height < window.innerHeight - 1) return;
      const y = window.scrollY;
      if (y < 1) return;
      window.scrollTo(window.scrollX, y - 1);
      window.scrollTo(window.scrollX, y);
    };
    vv?.addEventListener("resize", settle);
    return () => {
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", update);
      vv?.removeEventListener("resize", settle);
      delete root.dataset.typing;
    };
  }, []);
}

/** Seconds since the workout in progress started, or null when there is none. */
function useWorkoutClock() {
  const current = useCurrentWorkout();
  const now = useNow();
  if (!current.data) return null;
  const seconds = Math.max(0, Math.floor((now - Date.parse(current.data.startedAt)) / 1000));
  return { name: current.data.name, elapsed: formatDuration(seconds) };
}

/** Desktop: a way back to the workout in progress, at the foot of the sidebar. */
function ResumeCard() {
  const clock = useWorkoutClock();
  if (!clock) return null;
  return (
    <Link href="/fitness/workout" className="flex flex-col gap-2.5 rounded-xl border border-line bg-accent-soft p-3.5">
      <span className="label text-accent!">In progress</span>
      <span className="flex items-baseline justify-between gap-2">
        <span className="truncate text-sm font-semibold">{clock.name}</span>
        <span className="font-mono text-sm text-muted tabular-nums">{clock.elapsed}</span>
      </span>
      <span className="rounded-lg bg-accent py-2 text-center text-sm font-semibold text-on-accent">Resume workout</span>
    </Link>
  );
}

/** Phones: a floating way back to the workout in progress, bottom left, clear of the page's own buttons and action bar. */
function ResumeButton() {
  const clock = useWorkoutClock();
  if (!clock) return null;
  return (
    <Link
      href="/fitness/workout"
      data-floating
      aria-label={`Resume ${clock.name}`}
      className="fixed bottom-[calc(var(--tabbar-h)+var(--action-bar-h,0px)+1rem)] left-4 z-30 flex h-14 items-center gap-2.5 rounded-full bg-accent pr-5 pl-4 text-sm font-semibold text-on-accent shadow-lg shadow-black/30 active:scale-95 md:hidden"
    >
      <Icon name="fitness" size={20} />
      Resume
      <span className="font-mono tabular-nums opacity-80">{clock.elapsed}</span>
    </Link>
  );
}

/** How many routines are due, on a tab. */
function DueBadge({ count, className = "" }: { count: number; className?: string }) {
  return (
    <span
      aria-label={`${count} ${count === 1 ? "routine" : "routines"} due`}
      className={`flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 font-mono text-[0.625rem] leading-none font-semibold text-white ${className}`}
    >
      {count}
    </span>
  );
}
