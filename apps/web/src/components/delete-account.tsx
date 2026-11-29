"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { PRIVACY_URL } from "@/lib/links";
import { Icon } from "./icons";
import { Button, ErrorText, Field, Input } from "./ui";

const CONFIRMATION = "DELETE";

const problems: Record<string, string> = {
  wrong_password: "That password isn't right.",
  confirmation_required: `Type ${CONFIRMATION} to confirm.`,
  admin_account: "This is the admin account for this instance, so it can't be deleted from here.",
  account_closed: "This account is already closed.",
};

/**
 * The foot of the profile page. One line until opened; then it says what
 * deleting does and asks for the password (or, without one, a typed word).
 */
export function DeleteAccountSection() {
  const [open, setOpen] = useState(false);
  return (
    <section className="flex flex-col gap-3">
      <h2 className="label">Delete account</h2>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="delete-account"
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-14 items-center gap-3 rounded-xl border border-line bg-surface px-4 text-left hover:bg-raised"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-semibold">Delete your account</span>
          <span className="truncate text-xs text-muted">Closes it now; everything is deleted after 30 days</span>
        </span>
        <span className="text-sm font-medium text-accent">{open ? "Close" : "Open"}</span>
        <Icon name="chevron" size={16} className={`text-muted transition-transform ${open ? "rotate-90" : ""}`} />
      </button>
      {open && <DeleteAccountForm onCancel={() => setOpen(false)} />}
    </section>
  );
}

function DeleteAccountForm({ onCancel }: { onCancel: () => void }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const status = useQuery({
    queryKey: ["account"],
    queryFn: async () => {
      const res = await api.account.$get();
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      return res.json();
    },
  });
  const remove = useMutation({
    mutationFn: async () => {
      const res = await api.account.delete.$post({
        json: status.data?.hasPassword ? { password } : { confirm },
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? "failed");
      }
      return res.json();
    },
    onSuccess: async () => {
      // The server has already ended every session; this clears the cookie too.
      await authClient.signOut().catch(() => {});
      // Leaving the signed-in area drops its query cache with it.
      router.replace("/account-deleted");
    },
  });

  if (status.isPending) return <p className="text-sm text-muted">Loading…</p>;
  if (status.isError) return <ErrorText>Could not load your account. Reload to try again.</ErrorText>;

  const days = status.data.graceDays;
  const ready = status.data.hasPassword ? password.length > 0 : confirm.trim().toUpperCase() === CONFIRMATION;

  return (
    <form
      id="delete-account"
      className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) remove.mutate();
      }}
    >
      <div className="flex flex-col gap-2 text-sm">
        <p>
          <span className="font-semibold">Your account closes straight away.</span> You&apos;re signed out on every
          device and nothing in it can be seen or used.
        </p>
        <p>
          <span className="font-semibold">After {days} days, everything is permanently deleted:</span> workouts,
          templates, routines, custom exercises, measurements, goals and settings. That can&apos;t be undone.
        </p>
        <p className="text-muted">
          Changed your mind? Sign in before then and choose Restore. We&apos;ll email you the date.
          {PRIVACY_URL && (
            <>
              {" "}
              <a className="underline" href={PRIVACY_URL} target="_blank" rel="noreferrer">
                What we keep and why
              </a>
            </>
          )}
        </p>
      </div>
      {status.data.hasPassword ? (
        <Field label="Your password">
          <Input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>
      ) : (
        <Field label={`Type ${CONFIRMATION} to confirm`}>
          <Input value={confirm} autoComplete="off" onChange={(e) => setConfirm(e.target.value)} required />
        </Field>
      )}
      <ErrorText>{remove.isError && (problems[remove.error.message] ?? "Could not delete your account. Try again.")}</ErrorText>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="submit"
          variant="danger"
          className="border border-danger"
          disabled={!ready || remove.isPending}
        >
          {remove.isPending ? "Deleting…" : "Delete my account"}
        </Button>
        <Button type="button" variant="secondary" disabled={remove.isPending} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
