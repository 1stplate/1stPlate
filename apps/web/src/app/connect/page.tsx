import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { headers } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";
import { ConnectForm } from "@/components/connect-form";
import { Logo } from "@/components/logo";
import { auth } from "@/server/auth";
import { getPlan } from "@/server/plans";
import { requireUser } from "@/server/session";

export const metadata = { title: "Connect an app · 1stPlate" };

/** Keeps only the signed authorize parameters, so the signature can be checked. */
async function verifiedQuery(params: Record<string, string | string[] | undefined>) {
  const all = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) for (const one of [v].flat()) if (one !== undefined) all.append(k, one);
  const signed = new Set(["sig", "ba_param", ...all.getAll("ba_param")]);
  const query = new URLSearchParams([...all].filter(([k]) => signed.has(k)));
  const { secret } = await auth.$context;
  return (await verifyOAuthQueryParams(query.toString(), secret)) ? query : null;
}

/** Where the app sends people back to, as something a person can check. */
function destination(uri: string | null) {
  if (!uri) return null;
  try {
    const url = new URL(uri);
    return url.host || uri;
  } catch {
    return uri;
  }
}

async function Consent({ searchParams }: { searchParams: PageProps<"/connect">["searchParams"] }) {
  const me = await requireUser();
  const query = await verifiedQuery(await searchParams);
  if (!query) return <Problem text="This link has expired or was changed. Start connecting again from the app." />;
  const clientId = query.get("client_id") ?? "";
  const client = await auth.api.getOAuthClientPublic({ query: { client_id: clientId }, headers: await headers() }).catch(() => null);
  if (!client) return <Problem text="This app isn't known here. Start connecting again from the app." />;
  const allowed = (await getPlan(me.id)).limits.mcp;
  const clientUrl = /^https:\/\//.test(clientId) ? destination(clientId) : null;
  return (
    <ConnectForm
      appName={client.client_name ?? "An app"}
      appSite={clientUrl}
      sendsTo={destination(query.get("redirect_uri"))}
      email={me.email}
      allowed={allowed}
    />
  );
}

function Problem({ text }: { text: string }) {
  return (
    <div className="flex w-full max-w-sm flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">Can&apos;t connect</h1>
      <p className="text-muted">{text}</p>
      <Link href="/dashboard" className="font-medium text-accent">
        Go to 1stPlate
      </Link>
    </div>
  );
}

/** Where an AI app (Claude and others) asks to read and change the user's training data. */
export default function ConnectPage({ searchParams }: PageProps<"/connect">) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-10 p-6">
      <Logo size={32} />
      <Suspense>
        <Consent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
