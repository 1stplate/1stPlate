/**
 * Cross-origin access for what MCP clients call from a browser (Claude on
 * claude.ai checks a server from the page): the MCP endpoint, OAuth discovery
 * and the OAuth token endpoints. They use bearer tokens, never cookies, so any
 * origin may call them; credentials are never allowed.
 */
const HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
  "access-control-allow-headers": "authorization, content-type, accept, mcp-protocol-version, mcp-session-id, last-event-id, dpop",
  "access-control-expose-headers": "www-authenticate, mcp-session-id, mcp-protocol-version",
  "access-control-max-age": "86400",
};

/** The response with CORS headers added. */
export function withCors(response: Response) {
  const out = new Response(response.body, response);
  for (const [k, v] of Object.entries(HEADERS)) out.headers.set(k, v);
  return out;
}

/** The answer to a CORS preflight. */
export const preflight = () => new Response(null, { status: 204, headers: HEADERS });

/** OAuth endpoints MCP clients call directly. Everything else under /api/auth keeps same-origin only. */
export const isPublicOAuthPath = (pathname: string) =>
  /^\/api\/auth\/(oauth2\/(token|register|revoke|introspect|userinfo)|jwks)$/.test(pathname);
