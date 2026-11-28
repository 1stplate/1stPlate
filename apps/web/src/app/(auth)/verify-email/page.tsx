import { Suspense } from "react";
import { VerifyEmailStatus } from "@/components/password-reset";

export const metadata = { title: "Confirm email · 1stplate" };

export default function VerifyEmailPage() {
  return (
    <Suspense>
      <VerifyEmailStatus />
    </Suspense>
  );
}
