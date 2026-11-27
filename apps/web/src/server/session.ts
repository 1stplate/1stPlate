import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";

/** The signed-in user, or a redirect to the sign-in page. */
export async function requireUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");
  return { id: session.user.id, name: session.user.name, email: session.user.email };
}

/** Send signed-in visitors straight to the app. */
export async function redirectIfSignedIn() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (session) redirect("/dashboard");
}
