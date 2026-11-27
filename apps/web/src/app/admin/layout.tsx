import type { Metadata } from "next";
import { type ReactNode, Suspense } from "react";
import { AdminGate, AdminShell } from "@/components/admin-shell";
import { getAdminViewer } from "@/server/session";

export const metadata: Metadata = {
  title: "Admin · 1stplate",
  robots: { index: false, follow: false },
};

// Served at /admin, or at the root of ADMIN_URL's host (see src/proxy.ts). Sign-in
// happens in place, so it works the same either way. The API enforces access
// on its own; this gate only decides what to show.
async function AdminOnly({ children }: { children: ReactNode }) {
  const viewer = await getAdminViewer();
  if (!viewer) return <AdminGate />;
  if (!viewer.isAdmin) return <AdminGate forbiddenEmail={viewer.email} />;
  return <AdminShell email={viewer.email}>{children}</AdminShell>;
}

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense>
      <AdminOnly>{children}</AdminOnly>
    </Suspense>
  );
}
