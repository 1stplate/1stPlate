const hosts = process.env.ALLOWED_HOSTS?.split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);

/**
 * ALLOWED_HOSTS (comma-separated host:port values) refuses any other Host
 * header. The desktop app sets it, so a web page that points its own domain
 * at 127.0.0.1 (DNS rebinding) can't reach the app on this computer.
 */
export const hostAllowed = (host: string | null | undefined) => !hosts?.length || hosts.includes(host?.toLowerCase() ?? "");
