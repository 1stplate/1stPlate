import { Suspense } from "react";
import { redirectIfSignedIn } from "@/server/session";

async function SignedInRedirect() {
  await redirectIfSignedIn();
  return null;
}

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center p-6">
      <Suspense>
        <SignedInRedirect />
      </Suspense>
      {children}
    </main>
  );
}
