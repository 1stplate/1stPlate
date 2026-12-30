"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { SharePicker } from "@/components/share-picker";
import { Button, ErrorText } from "@/components/ui";
import { api } from "@/lib/api";
import { DEFAULT_SHARES, PENDING_INVITE_KEY, type Shares } from "@/lib/people";
import { PEOPLE_PATH } from "@/lib/people-data";

type Found = { token: string; name: string; kind: "buddy" | "coach" | "client"; signedIn: boolean };

const asks = {
  buddy: { title: "wants to be your workout buddy", text: "You'll see each other's workouts. Nothing else is shared." },
  coach: { title: "wants you as their coach", text: "You'll see what they share, and can add workouts and programs for them." },
  client: { title: "wants to coach you", text: "They'll see what you tick below. You can change it or remove them any time." },
} as const;
const problems: Record<string, string> = {
  own_invite: "This is your own invite. Send the link to someone else.",
  already_connected: "You're already connected.",
  not_found: "This invite has expired or was already used. Ask for a new one.",
};

/**
 * Where an invite link leads. The token sits after the # so it never reaches
 * server logs. It is kept in this browser while someone signs in or up.
 */
export function InvitePage() {
  const router = useRouter();
  const [found, setFound] = useState<Found | null>();
  const [shares, setShares] = useState<Shares>(DEFAULT_SHARES);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const token = window.location.hash.slice(1);
    localStorage.removeItem(PENDING_INVITE_KEY);
    let live = true;
    void (async () => {
      try {
        const [look, me] = await Promise.all([api.people.invites.look.$post({ json: { token } }), api.me.$get()]);
        if (!live) return;
        if (look.ok) setFound({ token, ...(await look.json()), signedIn: me.ok });
        else if ((look.status as number) === 400 || look.status === 404) setFound(null);
        else setError("Could not load the invite. Reload to try again.");
      } catch {
        if (live) setError("Could not load the invite. Reload to try again.");
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  if (found === undefined) return error ? <ErrorText>{error}</ErrorText> : <p className="text-sm text-muted">Loading…</p>;
  if (found === null)
    return (
      <div className="flex w-full max-w-md flex-col gap-5 rounded-xl border border-line bg-surface p-6">
        <h1 className="text-2xl font-semibold tracking-tight">This invite doesn&apos;t work</h1>
        <p className="text-muted">{problems.not_found}</p>
        <Link href="/dashboard" className="font-medium text-accent">
          Go to 1stPlate
        </Link>
      </div>
    );

  const ask = asks[found.kind];
  async function accept(token: string) {
    setPending(true);
    setError(undefined);
    try {
      const res = await api.people.invites.accept.$post({ json: { token, shares } });
      if (res.ok) return router.push(`${PEOPLE_PATH}/${(await res.json()).id}`);
      const body = (await (res as Response).json().catch(() => null)) as { error?: string } | null;
      setError(problems[body?.error ?? ""] ?? "Could not accept. Try again.");
    } catch {
      setError("Could not accept. Try again.");
    }
    setPending(false);
  }
  const keep = () => localStorage.setItem(PENDING_INVITE_KEY, found.token);

  return (
    <div className="flex w-full max-w-md flex-col gap-5 rounded-xl border border-line bg-surface p-6">
      <h1 className="text-2xl font-semibold tracking-tight">
        {found.name} {ask.title}
      </h1>
      <p className="text-muted">{ask.text}</p>
      {found.signedIn ? (
        <>
          {found.kind === "client" && <SharePicker value={shares} onChange={setShares} />}
          <ErrorText>{error}</ErrorText>
          <div className="flex gap-2">
            <Button type="button" disabled={pending} onClick={() => accept(found.token)}>
              Accept
            </Button>
            <Link href="/dashboard" className="rounded-lg border border-line px-4 py-2 text-sm font-medium hover:bg-raised">
              Not now
            </Link>
          </div>
        </>
      ) : (
        <div className="flex gap-2">
          <Link href="/sign-up" onClick={keep} className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent hover:opacity-90">
            Create account
          </Link>
          <Link href="/sign-in" onClick={keep} className="rounded-lg border border-line px-4 py-2 text-sm font-medium hover:bg-raised">
            Sign in
          </Link>
        </div>
      )}
    </div>
  );
}
