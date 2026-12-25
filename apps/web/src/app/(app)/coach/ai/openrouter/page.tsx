"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { PageHeader } from "@/components/ui";
import { useFinishOpenRouter } from "@/lib/ai-key";
import { useStartCoach } from "@/lib/coach";

/** Where OpenRouter sends people back to after they sign in. */
export default function OpenRouterPage() {
  const { mutate: finish, isError } = useFinishOpenRouter();
  const { mutate: start, isError: startFailed } = useStartCoach();
  const begun = useRef(false);

  useEffect(() => {
    // The code works once, and effects can run twice in development.
    if (begun.current) return;
    begun.current = true;
    const { search, pathname } = window.location;
    window.history.replaceState(window.history.state, "", pathname);
    finish(search, { onSuccess: () => start() });
  }, [finish, start]);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <PageHeader title="Your AI" eyebrow={<Link href="/coach">Coach</Link>} />
      {isError || startFailed ? (
        <p role="alert" className="text-sm">
          {isError ? "OpenRouter wasn't connected." : "OpenRouter is connected, but the coach didn't turn on."}{" "}
          <Link href="/coach/ai" className="font-medium text-accent">
            Try again
          </Link>
        </p>
      ) : (
        <p className="text-sm text-muted">Connecting OpenRouter…</p>
      )}
    </div>
  );
}
