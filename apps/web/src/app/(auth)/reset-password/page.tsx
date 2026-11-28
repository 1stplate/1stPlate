import { Suspense } from "react";
import { ResetPasswordForm } from "@/components/password-reset";

export const metadata = { title: "Choose a new password · 1stplate" };

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetPasswordForm />
    </Suspense>
  );
}
