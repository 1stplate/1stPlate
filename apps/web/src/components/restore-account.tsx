"use client";

import { QueryClient, QueryClientProvider, useMutation, useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, ok } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { Button, ErrorText } from "./ui";

/** Shown to a closed account that signs in during its grace period. */
export function RestoreAccount() {
  const [queryClient] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={queryClient}>
      <Restore />
    </QueryClientProvider>
  );
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "long" });

function Restore() {
  const router = useRouter();
  const status = useQuery({
    queryKey: ["account"],
    queryFn: async () => (await ok(api.account.$get())).json(),
  });
  const restore = useMutation({
    mutationFn: async () => (await ok(api.account.restore.$post())).json(),
    onSuccess: () => router.replace("/dashboard"),
  });

  async function signOut() {
    await authClient.signOut();
    router.replace("/sign-in");
  }

  const purgeAfter = status.data?.purgeAfter;

  return (
    <div className="flex w-full max-w-sm flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">Account closed</h1>
      {status.isPending && <p className="text-muted">Loading…</p>}
      <ErrorText>{status.isError && "Could not load your account. Reload to try again."}</ErrorText>
      {purgeAfter && (
        <>
          <p className="text-muted">
            This account is scheduled for deletion on{" "}
            <span className="font-medium text-foreground">{dateFormat.format(new Date(purgeAfter))}</span>. Until
            then you can restore it, with everything in it.
          </p>
          <ErrorText>{restore.isError && "Could not restore your account. Try again."}</ErrorText>
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => restore.mutate()} disabled={restore.isPending}>
              {restore.isPending ? "Restoring…" : "Restore my account"}
            </Button>
            <Button variant="secondary" onClick={signOut} disabled={restore.isPending}>
              Sign out
            </Button>
          </div>
          <a href="/api/v1/account/export" download className="text-sm font-medium text-accent hover:underline">
            Download my data
          </a>
        </>
      )}
    </div>
  );
}
