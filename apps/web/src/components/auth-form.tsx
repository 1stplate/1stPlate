"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { PRIVACY_URL } from "@/lib/links";
import { PENDING_TIMEZONE_KEY } from "@/lib/profile";
import { Button, ErrorText, Field, Input } from "./ui";

/**
 * Sign-in or sign-up form. By default it goes to the dashboard afterwards;
 * `onSignedIn` replaces that and drops the sign-in/sign-up switch (the admin
 * area signs in on the spot and has no sign-up).
 *
 * When the instance sends email, a new account has to confirm its address
 * before it gets a session: sign-up then ends on a "check your email" step.
 */
export function AuthForm({
  mode,
  onSignedIn,
}: {
  mode: "sign-in" | "sign-up";
  onSignedIn?: () => void;
}) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const [checkEmail, setCheckEmail] = useState<string>();
  const signUp = mode === "sign-up";

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setError(undefined);
    setPending(true);
    const email = String(form.get("email"));
    const password = String(form.get("password"));
    if (signUp && password !== String(form.get("confirm"))) {
      setError("Passwords don't match.");
      setPending(false);
      return;
    }
    const { data, error } = signUp
      ? await authClient.signUp.email({ name: String(form.get("name")), email, password })
      : await authClient.signIn.email({ email, password });
    if (error) {
      setError(
        error.code === "EMAIL_NOT_VERIFIED"
          ? "Confirm your email first. We've sent a fresh link to your inbox."
          : (error.message ?? "Something went wrong. Try again."),
      );
      setPending(false);
      return;
    }
    if (signUp) {
      // Start the new profile in the browser's time zone; changeable in Settings.
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (!data?.token) {
        // No session until the email is confirmed; the app shell applies it on first visit.
        localStorage.setItem(PENDING_TIMEZONE_KEY, timezone);
        formElement.reset();
        setPending(false);
        setCheckEmail(email);
        return;
      }
      await api.profile.$patch({ json: { timezone } }).catch(() => {});
    }
    // Next.js keeps the previous screen mounted but hidden; don't leave the password in it.
    formElement.reset();
    setPending(false);
    if (onSignedIn) onSignedIn();
    // Signing in for an AI app (OAuth): the auth client is already taking the browser on to /connect.
    else if (!new URLSearchParams(window.location.search).has("sig")) router.push("/dashboard");
  }

  if (checkEmail) return <CheckEmail email={checkEmail} />;

  return (
    <form onSubmit={submit} className="flex w-full max-w-sm flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">
        {signUp ? "Create your account" : onSignedIn ? "Sign in" : "Welcome back"}
      </h1>
      {signUp && (
        <Field label="Name">
          <Input name="name" autoComplete="name" required />
        </Field>
      )}
      <Field label="Email">
        <Input name="email" type="email" autoComplete="email" required />
      </Field>
      <Field label="Password">
        <Input
          name="password"
          type="password"
          autoComplete={signUp ? "new-password" : "current-password"}
          minLength={8}
          required
        />
      </Field>
      {signUp && (
        <Field label="Confirm password">
          <Input name="confirm" type="password" autoComplete="new-password" minLength={8} required />
        </Field>
      )}
      {!signUp && !onSignedIn && (
        <Link className="-mt-2 self-end text-sm text-muted underline" href="/forgot-password">
          Forgot password?
        </Link>
      )}
      <ErrorText>{error}</ErrorText>
      <Button type="submit" disabled={pending}>
        {signUp ? "Create account" : "Sign in"}
      </Button>
      {signUp && PRIVACY_URL && (
        <p className="text-xs text-muted">
          By creating an account you agree to how we handle your data, set out in our{" "}
          <a className="underline" href={PRIVACY_URL} target="_blank" rel="noreferrer">
            privacy policy
          </a>
          .
        </p>
      )}
      {!onSignedIn && (
        <>
          <p className="flex items-center gap-3 text-sm text-muted">
            <span className="h-px flex-1 bg-line" />
            {signUp ? "Have an account?" : "New here?"}
            <span className="h-px flex-1 bg-line" />
          </p>
          <Link
            href={signUp ? "/sign-in" : "/sign-up"}
            className="rounded-lg border border-line px-4 py-2 text-center text-sm font-medium transition-colors hover:bg-raised"
          >
            {signUp ? "Sign in" : "Create account"}
          </Link>
        </>
      )}
    </form>
  );
}

/** After sign-up when the address has to be confirmed. */
function CheckEmail({ email }: { email: string }) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");

  async function resend() {
    setState("sending");
    const { error } = await authClient.sendVerificationEmail({ email });
    setState(error ? "failed" : "sent");
  }

  return (
    <div className="flex w-full max-w-sm flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">Check your email</h1>
      <p className="text-muted">
        We sent a link to <span className="font-medium text-foreground">{email}</span>. Open it to confirm
        your address and you&apos;ll be signed in. The link works for one hour.
      </p>
      <p className="text-sm text-muted">
        Nothing there? Check your spam folder, or{" "}
        <button
          type="button"
          className="font-medium underline disabled:opacity-50"
          onClick={resend}
          disabled={state === "sending" || state === "sent"}
        >
          {state === "sent" ? "link sent again" : "send it again"}
        </button>
        .
      </p>
      <ErrorText>{state === "failed" ? "Couldn't send the email. Try again in a minute." : undefined}</ErrorText>
      <p className="text-sm text-muted">
        <Link className="font-medium underline" href="/sign-in">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}
