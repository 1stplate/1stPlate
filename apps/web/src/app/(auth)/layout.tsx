import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/logo";
import { redirectIfSignedIn } from "@/server/session";

async function SignedInRedirect() {
  await redirectIfSignedIn();
  return null;
}

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-10 p-6">
      <Link href="/" aria-label="1stplate home">
        <Logo size={32} />
      </Link>
      <Suspense>
        <SignedInRedirect />
      </Suspense>
      {children}
    </main>
  );
}
