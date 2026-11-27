/**
 * The origin the admin area is served from (for example
 * https://admin.1stplate.com), from `ADMIN_URL`. Undefined when it is not set,
 * in which case the admin area lives at /admin on the app's own origin.
 *
 * Read by the proxy (host routing) and by Better Auth (trusted origins), so it
 * must stay free of server-only imports.
 */
export function adminOrigin(): URL | undefined {
  const raw = process.env.ADMIN_URL?.trim();
  return raw ? new URL(new URL(raw).origin) : undefined;
}
