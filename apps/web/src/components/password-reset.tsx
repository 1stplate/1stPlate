"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { Button, ErrorText, Field, Input } from "./ui";

const frame = "flex w-full max-w-sm flex-col gap-4";
const heading = "text-2xl font-semibold tracking-tight";

function BackToSignIn() {
  return (
    <p className="text-sm text-muted">
      <Link className="font-medium underline" href="/sign-in">
        Back to sign in
      </Link>
    </p>
  );
}

/** Asks for an email and sends a reset link. Answers the same whether or not the account exists. */
export function ForgotPasswordForm() {
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const [sentTo, setSentTo] = useState<string>();

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email"));
    setError(undefined);
    setPending(true);
    const { error } = await authClient.requestPasswordReset({ email, redirectTo: "/reset-password" });
    setPending(false);
    if (error) {
      setError(
        error.code === "RESET_PASSWORD_DISABLED"
          ? "This server isn't set up to send email, so passwords can't be reset here. Ask the person who runs it."
          : (error.message ?? "Something went wrong. Try again."),
      );
      return;
    }
    setSentTo(email);
  }

  if (sentTo) {
    return (
      <div className={frame}>
        <h1 className={heading}>Check your email</h1>
        <p className="text-muted">
          If there&apos;s an account for <span className="font-medium text-foreground">{sentTo}</span>,
          we&apos;ve sent it a link to choose a new password. The link works for one hour.
        </p>
        <BackToSignIn />
      </div>
    );
  }

  return (
    <form onSubmit={submit} className={frame}>
      <h1 className={heading}>Reset your password</h1>
      <p className="text-sm text-muted">Enter the email you signed up with and we&apos;ll send you a link.</p>
      <Field label="Email">
        <Input name="email" type="email" autoComplete="email" required />
      </Field>
      <ErrorText>{error}</ErrorText>
      <Button type="submit" disabled={pending}>
        Send reset link
      </Button>
      <BackToSignIn />
    </form>
  );
}

/** The page the emailed link lands on: `?token=…`, or `?error=INVALID_TOKEN` when it expired. */
export function ResetPasswordForm() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get("token");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  if (!token || params.get("error")) {
    return (
      <div className={frame}>
        <h1 className={heading}>That link has expired</h1>
        <p className="text-muted">Reset links work once, for one hour. Ask for a new one and use the latest email.</p>
        <Link
          className="rounded-lg bg-accent px-4 py-2 text-center text-sm font-medium text-on-accent hover:opacity-90"
          href="/forgot-password"
        >
          Send a new link
        </Link>
        <BackToSignIn />
      </div>
    );
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const newPassword = String(form.get("password"));
    if (newPassword !== String(form.get("confirm"))) {
      setError("The two passwords don't match.");
      return;
    }
    setError(undefined);
    setPending(true);
    const { error } = await authClient.resetPassword({ newPassword, token: token! });
    setPending(false);
    if (error) {
      setError(
        error.code === "INVALID_TOKEN"
          ? "That link has expired. Ask for a new one from the sign-in page."
          : (error.message ?? "Something went wrong. Try again."),
      );
      return;
    }
    setDone(true);
  }

  if (done) {
    return (
      <div className={frame}>
        <h1 className={heading}>Password changed</h1>
        <p className="text-muted">
          You&apos;ve been signed out everywhere else. Sign in with your new password.
        </p>
        <Button onClick={() => router.push("/sign-in")}>Sign in</Button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className={frame}>
      <h1 className={heading}>Choose a new password</h1>
      <Field label="New password">
        <Input name="password" type="password" autoComplete="new-password" minLength={8} required />
      </Field>
      <Field label="Confirm new password">
        <Input name="confirm" type="password" autoComplete="new-password" minLength={8} required />
      </Field>
      <ErrorText>{error}</ErrorText>
      <Button type="submit" disabled={pending}>
        Change password
      </Button>
    </form>
  );
}

/**
 * Where confirmation links land. A good link signs the user in, and the auth layout sends them
 * on to the dashboard before this renders; so reaching it means the link didn't work.
 */
export function VerifyEmailStatus() {
  const params = useSearchParams();
  const expired = params.get("error")?.toLowerCase().includes("expired");
  return (
    <div className={frame}>
      <h1 className={heading}>{expired ? "That link has expired" : "That link didn't work"}</h1>
      <p className="text-muted">
        Confirmation links work once, for one hour. Sign in and we&apos;ll email you a fresh one.
      </p>
      <Link
        className="rounded-lg bg-accent px-4 py-2 text-center text-sm font-medium text-on-accent hover:opacity-90"
        href="/sign-in"
      >
        Sign in
      </Link>
    </div>
  );
}
