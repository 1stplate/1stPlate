"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { AuthForm } from "./auth-form";
import { Logo } from "./logo";
import { Button } from "./ui";

function useSignOut() {
  const router = useRouter();
  return async () => {
    await authClient.signOut();
    router.refresh();
  };
}

function Brand() {
  return (
    <span className="flex items-center gap-3">
      <Logo />
      <span className="label text-accent!">Admin</span>
    </span>
  );
}

/** Frame for the admin pages once the admin is signed in. */
export function AdminShell({ email, children }: { email: string; children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  const signOut = useSignOut();
  return (
    <QueryClientProvider client={queryClient}>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-8">
          <Brand />
          <span className="flex items-center gap-3 text-sm text-muted">
            <span className="hidden sm:inline">{email}</span>
            <Button variant="secondary" onClick={signOut}>
              Sign out
            </Button>
          </span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 md:px-8 md:py-8">{children}</main>
    </QueryClientProvider>
  );
}

/** Shown instead of the admin pages: a sign-in form, or a dead end for other accounts. */
export function AdminGate({ forbiddenEmail }: { forbiddenEmail?: string }) {
  const router = useRouter();
  const signOut = useSignOut();
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-10 p-6">
      <Brand />
      {forbiddenEmail ? (
        <div className="flex w-full max-w-sm flex-col gap-4">
          <h1 className="text-2xl font-semibold tracking-tight">Not an admin account</h1>
          <p className="text-sm text-muted">
            {forbiddenEmail} is signed in, but it cannot manage this instance. Sign out to use a
            different account.
          </p>
          <Button onClick={signOut}>Sign out</Button>
        </div>
      ) : (
        <AuthForm mode="sign-in" onSignedIn={() => router.refresh()} />
      )}
    </main>
  );
}
