/** The scope an MCP client asks for to read and change the user's training data. */
export const MCP_SCOPES = ["coach"] as const;

/**
 * The MCP endpoint's address, which OAuth tokens are bound to. Null when the
 * instance's address can't carry OAuth (plain http on anything but
 * localhost, e.g. a LAN server): then only personal access tokens work.
 */
export function mcpResource(base = process.env.BETTER_AUTH_URL): string | null {
  if (!base) return null;
  try {
    const url = new URL("/api/mcp", base);
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    return url.protocol === "https:" || (url.protocol === "http:" && loopback) ? url.toString() : null;
  } catch {
    return null;
  }
}
