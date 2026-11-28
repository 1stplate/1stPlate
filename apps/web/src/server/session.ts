import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { accountState } from "./account-deletion";
import { isAdmin } from "./admin";
import { auth } from "./auth";

/**
 * The session and what state its account is in. An account past its deletion
 * grace period counts as signed out (see server/account-deletion.ts).
 */
async function currentSession() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const state = accountState(session.user);
  return state === "gone" ? null : { user: session.user, state };
}

/** The signed-in user, or a redirect to the sign-in page (or, for a closed account, to the restore page). */
export async function requireUser() {
  const session = await currentSession();
  if (!session) redirect("/sign-in");
  if (session.state === "closed") redirect("/account-closed");
  return { id: session.user.id, name: session.user.name, email: session.user.email };
}

/** For the restore page: only a closed account belongs there. */
export async function requireClosedAccount() {
  const session = await currentSession();
  if (!session) redirect("/sign-in");
  if (session.state !== "closed") redirect("/dashboard");
}

/** Who is looking at the admin area: null when signed out. A closed account counts as signed out. */
export async function getAdminViewer() {
  const session = await currentSession();
  if (!session || session.state !== "active") return null;
  return { email: session.user.email, isAdmin: await isAdmin(session.user) };
}

/** Send signed-in visitors straight to the app. */
export async function redirectIfSignedIn() {
  const session = await currentSession();
  if (!session) return;
  redirect(session.state === "closed" ? "/account-closed" : "/dashboard");
}
