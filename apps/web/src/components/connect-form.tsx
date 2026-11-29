"use client";

import Link from "next/link";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { Button, ErrorText } from "./ui";

/** Approve or deny an AI app. The auth client sends the browser back to the app afterwards. */
export function ConnectForm({
  appName,
  appSite,
  sendsTo,
  email,
  allowed,
}: {
  appName: string;
  appSite: string | null;
  sendsTo: string | null;
  email: string;
  allowed: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function answer(accept: boolean) {
    setPending(true);
    setError(undefined);
    const { error } = await authClient.oauth2.consent({ accept });
    if (error) {
      setError("Something went wrong. Start connecting again from the app.");
      setPending(false);
    }
  }

  return (
    <div className="flex w-full max-w-sm flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">Connect {appName}?</h1>
      <p className="text-muted">
        It will be able to read and change your workouts, templates, routines, goals, measurements, nutrition targets and
        mood for <span className="font-medium text-foreground">{email}</span>.
      </p>
      <dl className="flex flex-col gap-1 text-sm text-muted">
        {appSite && (
          <div>
            <dt className="inline">App&apos;s address: </dt>
            <dd className="inline font-medium text-foreground">{appSite}</dd>
          </div>
        )}
        {sendsTo && (
          <div>
            <dt className="inline">Returns you to: </dt>
            <dd className="inline font-medium text-foreground">{sendsTo}</dd>
          </div>
        )}
      </dl>
      <p className="text-xs text-muted">The app chose its own name. Only connect apps you trust.</p>
      {allowed ? null : (
        <p className="rounded-lg border border-line bg-surface p-3 text-sm">
          Connecting AI coaches needs the Pro plan.{" "}
          <Link href="/profile" className="font-medium text-accent">
            See plans
          </Link>
        </p>
      )}
      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2">
        {allowed && (
          <Button type="button" disabled={pending} onClick={() => answer(true)}>
            Connect
          </Button>
        )}
        <Button type="button" variant="secondary" disabled={pending} onClick={() => answer(false)}>
          {allowed ? "Cancel" : "Go back"}
        </Button>
      </div>
      <p className="text-xs text-muted">You can disconnect it any time under Profile → Connections.</p>
    </div>
  );
}
