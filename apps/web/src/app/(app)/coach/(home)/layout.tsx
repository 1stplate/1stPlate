import type { ReactNode } from "react";
import { CoachNav } from "@/components/section-nav";

export default function CoachLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <CoachNav />
      {children}
    </div>
  );
}
