"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { Button, ErrorText, Field, Input } from "./ui";

/**
 * Sign-in or sign-up form. By default it goes to the dashboard afterwards;
 * `onSignedIn` replaces that and drops the sign-in/sign-up switch (the admin
 * area signs in on the spot and has no sign-up).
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
  const signUp = mode === "sign-up";

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setError(undefined);
    setPending(true);
    const email = String(form.get("email"));
    const password = String(form.get("password"));
    const { error } = signUp
      ? await authClient.signUp.email({ name: String(form.get("name")), email, password })
      : await authClient.signIn.email({ email, password });
    if (error) {
      setError(error.message ?? "Something went wrong. Try again.");
      setPending(false);
      return;
    }
    if (signUp) {
      // Start the new profile in the browser's time zone; changeable in Settings.
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      await api.profile.$patch({ json: { timezone } }).catch(() => {});
    }
    // Next.js keeps the previous screen mounted but hidden; don't leave the password in it.
    formElement.reset();
    setPending(false);
    if (onSignedIn) onSignedIn();
    else router.push("/dashboard");
  }

  return (
    <form onSubmit={submit} className="flex w-full max-w-sm flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">
        {signUp ? "Create your account" : "Sign in"}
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
      <ErrorText>{error}</ErrorText>
      <Button type="submit" disabled={pending}>
        {signUp ? "Create account" : "Sign in"}
      </Button>
      {!onSignedIn && (
        <p className="text-sm text-muted">
          {signUp ? "Already have an account? " : "New here? "}
          <Link className="font-medium underline" href={signUp ? "/sign-in" : "/sign-up"}>
            {signUp ? "Sign in" : "Create an account"}
          </Link>
        </p>
      )}
    </form>
  );
}
