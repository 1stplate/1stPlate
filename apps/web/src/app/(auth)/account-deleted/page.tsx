import Link from "next/link";

export const metadata = { title: "Account closed · 1stPlate" };

/** Where the profile page lands after the user deletes their account. */
export default function AccountDeletedPage() {
  return (
    <div className="flex w-full max-w-sm flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">Your account is closed</h1>
      <p className="text-muted">
        You&apos;ve been signed out on every device. Everything in your account will be permanently deleted after 30
        days; we&apos;ve emailed you the date.
      </p>
      <p className="text-sm text-muted">
        Changed your mind? Sign in before then and choose Restore to get it all back.
      </p>
      <p className="text-sm text-muted">
        <Link className="font-medium underline" href="/sign-in">
          Sign in
        </Link>
      </p>
    </div>
  );
}
