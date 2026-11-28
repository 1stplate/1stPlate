import { type ReactNode, Suspense } from "react";
import { Logo } from "@/components/logo";
import { requireClosedAccount } from "@/server/session";

// Only a closed account (deleted, inside its grace period) belongs here; the
// API enforces that on its own, this gate only decides what to show.
async function ClosedOnly({ children }: { children: ReactNode }) {
  await requireClosedAccount();
  return children;
}

export default function AccountClosedLayout({ children }: LayoutProps<"/account-closed">) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-10 p-6">
      <Logo size={32} />
      <Suspense>
        <ClosedOnly>{children}</ClosedOnly>
      </Suspense>
    </main>
  );
}
