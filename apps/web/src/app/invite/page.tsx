import { InvitePage } from "@/components/invite";
import { Logo } from "@/components/logo";

export const metadata = { title: "Invite · 1stPlate" };

export default function Page() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-10 p-6">
      <Logo size={32} />
      <InvitePage />
    </main>
  );
}
