import Link from "next/link";
import { Suspense } from "react";
import { redirectIfSignedIn } from "@/server/session";

async function SignedInRedirect() {
  await redirectIfSignedIn();
  return null;
}

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <Suspense>
        <SignedInRedirect />
      </Suspense>
      <h1 className="text-4xl font-semibold tracking-tight">1stplate</h1>
      <p className="max-w-md text-zinc-600 dark:text-zinc-400">
        Open-source tracking for training, nutrition and wellbeing. One place, any device,
        hosted by us or by you.
      </p>
      <div className="flex gap-3">
        <Link
          href="/sign-up"
          className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
        >
          Create account
        </Link>
        <Link
          href="/sign-in"
          className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium dark:border-zinc-700"
        >
          Sign in
        </Link>
      </div>
    </main>
  );
}
