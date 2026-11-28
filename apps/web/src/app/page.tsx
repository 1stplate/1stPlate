import Link from "next/link";
import { Suspense } from "react";
import { LogoMark } from "@/components/logo";
import { redirectIfSignedIn } from "@/server/session";

async function SignedInRedirect() {
  await redirectIfSignedIn();
  return null;
}

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-5 p-8 text-center">
      <Suspense>
        <SignedInRedirect />
      </Suspense>
      <LogoMark size={56} />
      <h1 className="text-4xl font-semibold tracking-tight">1stPlate</h1>
      <p className="max-w-md text-muted">
        Open-source tracking for training, nutrition and wellbeing. One place, any device,
        hosted by us or by you.
      </p>
      <div className="flex gap-3">
        <Link
          href="/sign-up"
          className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:opacity-90"
        >
          Create account
        </Link>
        <Link href="/sign-in" className="rounded-lg border border-line px-4 py-2 text-sm font-medium hover:bg-raised">
          Sign in
        </Link>
      </div>
    </main>
  );
}
