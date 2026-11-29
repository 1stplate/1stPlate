"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { Icon, type IconName } from "@/components/icons";
import { Logo } from "@/components/logo";
import { MOBILE_ACTION_SLOT, tabAction } from "@/components/primary-action";
import { useApplyPendingTimezone, useProfile } from "@/lib/profile";
import { useDueCount } from "@/lib/routines";
import { applyTheme } from "@/lib/theme";
import { formatDuration } from "@/lib/units";
import { useCurrentWorkout, useNow } from "@/lib/workouts";

type Area = { href: string; match: string; label: string; icon: IconName; soon?: boolean };

/** The five areas of the app. Fitness opens on the workout screen. */
const areas: Area[] = [
  { href: "/dashboard", match: "/dashboard", label: "Dashboard", icon: "dashboard" },
  { href: "/fitness/workout", match: "/fitness", label: "Fitness", icon: "fitness" },
  { href: "/nutrition", match: "/nutrition", label: "Nutrition", icon: "nutrition", soon: true },
  { href: "/recovery", match: "/recovery", label: "Recovery", icon: "recovery", soon: true },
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

function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const onLogger = pathname.startsWith("/fitness/workout");
  // Not the ticking clock: the shell shouldn't re-render every second.
  const inProgress = Boolean(useCurrentWorkout().data);
  const theme = useProfile().data?.theme;
  // Routines due now or past due, shown on the Dashboard tab.
  const due = useDueCount();
  const badge = (area: Area) => (area.href === "/dashboard" && due > 0 ? due : 0);
  useApplyPendingTimezone();
  useEffect(() => {
    if (theme) applyTheme(theme);
  }, [theme]);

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
                {area.soon && <span className="label text-[0.625rem]!">Soon</span>}
                {badge(area) > 0 && <DueBadge count={badge(area)} />}
              </Link>
            );
          })}
        </nav>
        <div className="flex-1" />
        {!onLogger && <ResumeCard />}
      </aside>

      <main className="flex w-full flex-1 flex-col md:pl-(--sidebar-w)">
        <div className={`mx-auto w-full max-w-5xl flex-1 px-4 pt-[calc(1.5rem+env(safe-area-inset-top))] ${onLogger ? "pb-[calc(var(--tabbar-h)+6rem)]" : "pb-[calc(var(--tabbar-h)+1.5rem)]"} md:px-8 md:pt-8 md:pb-12`}>
          {children}
        </div>
      </main>

      {/* Installed on a phone the page runs under the status bar; keep that strip opaque. */}
      <div aria-hidden className="fixed inset-x-0 top-0 z-40 h-[env(safe-area-inset-top)] bg-background md:hidden" />

      <div className="fixed inset-x-0 bottom-0 z-30 md:hidden">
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
          {/* A workout in progress takes the slot; otherwise the page's main action, if it has one. */}
          {!onLogger && <ResumeTab />}
          <div id={MOBILE_ACTION_SLOT} className={!onLogger && inProgress ? "hidden" : "flex empty:hidden"} />
        </nav>
      </div>
    </>
  );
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

/** Mobile: the same, as the last slot of the tab bar, with the time so far. */
function ResumeTab() {
  const clock = useWorkoutClock();
  if (!clock) return null;
  return (
    <Link href="/fitness/workout" aria-label={`Resume ${clock.name}`} className={tabAction}>
      <span className="font-mono text-sm leading-none tabular-nums">{clock.elapsed}</span>
      Resume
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
