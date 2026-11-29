import Link from "next/link";
import { Suspense } from "react";
import { LogoMark } from "@/components/logo";
import { redirectIfSignedIn } from "@/server/session";

async function SignedInRedirect() {
  await redirectIfSignedIn();
  return null;
}

/** Split screen: a bold brand panel beside the form. Stacks on phones. */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="grid flex-1 md:grid-cols-2">
      <Suspense>
        <SignedInRedirect />
      </Suspense>
      <section className="relative flex flex-col justify-between gap-10 overflow-hidden bg-accent px-6 py-8 text-on-accent md:px-14 md:py-10">
        <Plates />
        <Link href="/" className="relative flex items-center gap-2.5 self-start text-base font-semibold tracking-tight">
          <LogoMark size={30} />
          1stPlate
        </Link>
        <div className="relative flex flex-col gap-4 md:gap-5">
          <p className="text-5xl leading-[0.92] font-extrabold tracking-[-0.045em] md:text-8xl lg:text-[104px]">
            Lift.
            <br />
            Eat.
            <br />
            Recover.
          </p>
          <p className="max-w-md text-base font-medium md:text-lg">
            One open-source tracker for training, nutrition and wellbeing.
          </p>
        </div>
      </section>
      <div className="flex items-center justify-center px-6 py-10">{children}</div>
    </main>
  );
}

/** Weight-plate rings behind the brand panel. */
function Plates() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 760 760"
      className="pointer-events-none absolute -bottom-[300px] -left-[120px] w-[760px] opacity-[0.12]"
    >
      <circle cx="380" cy="380" r="360" fill="none" stroke="currentColor" strokeWidth="56" />
      <circle cx="380" cy="380" r="250" fill="none" stroke="currentColor" strokeWidth="40" />
      <circle cx="380" cy="380" r="160" fill="none" stroke="currentColor" strokeWidth="28" />
      <circle cx="380" cy="380" r="40" fill="currentColor" />
    </svg>
  );
}
