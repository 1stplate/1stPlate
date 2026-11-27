import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isAdmin } from "./admin";
import { auth } from "./auth";

/** The signed-in user, or a redirect to the sign-in page. */
export async function requireUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");
  return { id: session.user.id, name: session.user.name, email: session.user.email };
}

/** Who is looking at the admin area: null when signed out. */
export async function getAdminViewer() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  return { email: session.user.email, isAdmin: await isAdmin(session.user) };
}

/** Send signed-in visitors straight to the app. */
export async function redirectIfSignedIn() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (session) redirect("/dashboard");
}
