"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useState } from "react";
import { formatDuration } from "@/lib/units";
import { useCurrentWorkout, useNow } from "@/lib/workouts";

const tabs = [
  { href: "/workout", label: "Workout" },
  { href: "/history", label: "History" },
  { href: "/routines", label: "Routines" },
  { href: "/exercises", label: "Exercises" },
  { href: "/settings", label: "Settings" },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [queryClient] = useState(() => new QueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <header className="sticky top-0 z-10 border-b border-zinc-200 bg-background dark:border-zinc-800">
        <div className="mx-auto flex w-full max-w-3xl items-center gap-3 px-4 py-3 sm:gap-6">
          <span className="hidden font-semibold tracking-tight sm:inline">1stplate</span>
          <nav className="-mx-2 flex min-w-0 gap-0.5 overflow-x-auto text-sm sm:mx-0 sm:gap-1">
            {tabs.map((tab) => {
              const active = pathname.startsWith(tab.href);
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  aria-current={active ? "page" : undefined}
                  className={`shrink-0 rounded-lg px-2.5 py-1.5 font-medium sm:px-3 ${
                    active
                      ? "bg-zinc-100 dark:bg-zinc-800"
                      : "text-zinc-600 hover:text-foreground dark:text-zinc-400"
                  }`}
                >
                  {tab.label}
                </Link>
              );
            })}
          </nav>
        </div>
      </header>
      {!pathname.startsWith("/workout") && <ResumeBanner />}
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6">{children}</main>
    </QueryClientProvider>
  );
}

/** A way back to the workout in progress from anywhere else in the app. */
function ResumeBanner() {
  const current = useCurrentWorkout();
  const now = useNow();
  if (!current.data) return null;
  const seconds = Math.max(0, Math.floor((now - Date.parse(current.data.startedAt)) / 1000));
  return (
    <Link
      href="/workout"
      className="block bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-700 dark:hover:bg-emerald-600"
    >
      <span className="mx-auto flex w-full max-w-3xl items-center gap-2 px-4 py-2 text-sm">
        <span className="font-medium">{current.data.name}</span>
        <span className="tabular-nums opacity-80">{formatDuration(seconds)}</span>
        <span className="ml-auto font-medium">Resume →</span>
      </span>
    </Link>
  );
}
