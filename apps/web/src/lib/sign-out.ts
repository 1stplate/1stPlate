import { api } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { rememberEndpoint, unsubscribe } from "@/lib/push";

/** Stops this device's notifications, which belong to the account being left. */
async function forgetDevice() {
  const endpoint = await unsubscribe();
  rememberEndpoint(null);
  if (endpoint) await api.notifications.devices.remove.$post({ json: { endpoint } });
}

/** Goes to `path` with a full page load, so nothing of the account used until now stays in memory. */
export function loadFresh(path: string) {
  window.location.href = path;
}

/** Signs out and goes to `to`. */
export async function signOut(to = "/sign-in") {
  await forgetDevice().catch(() => {});
  await authClient.signOut();
  loadFresh(to);
}
