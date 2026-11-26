import { type ReactNode, Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { requireUser } from "@/server/session";

// The session is read at request time, so the signed-in area streams in
// behind a Suspense boundary. The API enforces access on its own; this gate
// only decides what to show.
async function SignedInOnly({ children }: { children: ReactNode }) {
  await requireUser();
  return <AppShell>{children}</AppShell>;
}

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense>
      <SignedInOnly>{children}</SignedInOnly>
    </Suspense>
  );
}
