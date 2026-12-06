/** Browser side of push notifications: the service worker in public/sw.js and the Push API. */

/**
 * "ok": this browser can subscribe. "ios-browser": an iPhone or iPad outside
 * the Home Screen app, where Safari only allows push once 1stPlate is added
 * there. "none": no push support at all.
 */
export function pushSupport(): "ok" | "ios-browser" | "none" {
  if (typeof window === "undefined") return "none";
  const ok = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  if (ios && !standalone) return "ios-browser";
  return ok ? "ok" : "none";
}

const register = () => navigator.serviceWorker.register("/sw.js", { scope: "/" });

/** This device's current subscription, if it has one. */
export async function devicePush() {
  const reg = await navigator.serviceWorker.getRegistration("/");
  return (await reg?.pushManager.getSubscription()) ?? null;
}

/** Asks for permission and subscribes. Call from a tap: iOS refuses otherwise. Throws "denied" when refused. */
export async function subscribe(publicKey: string) {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("denied");
  await register();
  const reg = await navigator.serviceWorker.ready;
  return (
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromBase64Url(publicKey) }))
  );
}

/** Unsubscribes this device. Returns the endpoint it had, so the server can forget it. */
export async function unsubscribe() {
  const sub = await devicePush();
  if (!sub) return null;
  await sub.unsubscribe();
  return sub.endpoint;
}

function fromBase64Url(s: string) {
  const base64 = (s + "=".repeat((4 - (s.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

/** A short name for this device, like "iPhone" or "Chrome on Mac". */
export function deviceLabel() {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "iPad";
  const os = /Android/.test(ua) ? "Android" : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "this device";
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  return `${browser} on ${os}`;
}
