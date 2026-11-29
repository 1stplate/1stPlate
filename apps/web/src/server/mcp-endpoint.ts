import "server-only";
import { schema } from "@1stplate/db";
import { requireMcpAuth } from "@better-auth/mcp";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { and, eq } from "drizzle-orm";
import { accountState } from "./account-deletion";
import { bearerOf, TOKEN_PREFIX, userForToken } from "./api-tokens";
import { auth } from "./auth";
import { db } from "./db";
import { coachServer } from "./mcp";
import { MCP_SCOPES, mcpResource } from "./mcp-config";
import { getPlan } from "./plans";

const { oauthConsent, user: userTable } = schema;
type User = typeof auth.$Infer.Session.user;

const rpcError = (status: number, message: string, headers?: HeadersInit) =>
  Response.json({ jsonrpc: "2.0", error: { code: -32001, message }, id: null }, { status, headers });

/** Serve one MCP request for a known user, if their account and plan allow it. */
async function serve(request: Request, user: User) {
  if (accountState(user) !== "active") return rpcError(403, "This account is closed.");
  if (!(await getPlan(user.id)).limits.mcp) {
    return rpcError(403, "Connecting AI coaches needs the Pro plan or above on this instance.");
  }
  const origin = new URL(request.url).origin;
  return createMcpHandler(() => coachServer(user, origin)).fetch(request);
}

const resource = mcpResource();

/** OAuth access tokens: signed JWTs bound to this endpoint, checked by Better Auth. */
const withOAuth = resource
  ? requireMcpAuth(
      auth,
      async (request, claims) => {
        const userId = typeof claims.sub === "string" ? claims.sub : null;
        const clientId = typeof claims.azp === "string" ? claims.azp : typeof claims.client_id === "string" ? claims.client_id : null;
        if (!userId || !clientId) return rpcError(401, "Invalid token.");
        // Disconnecting an app on the Profile page takes effect at once, not when its token expires.
        const [consent] = await db
          .select({ id: oauthConsent.id })
          .from(oauthConsent)
          .where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId)))
          .limit(1);
        if (!consent) return rpcError(401, "This app was disconnected. Connect it again.");
        const [user] = await db.select().from(userTable).where(eq(userTable.id, userId));
        return user ? serve(request, user) : rpcError(401, "Invalid token.");
      },
      { resource, requiredScopes: MCP_SCOPES },
    )
  : null;

/**
 * Who may call: a personal access token (any instance) or an OAuth token
 * (instances with an https address, or localhost).
 */
export async function mcpEndpoint(request: Request) {
  const bearer = bearerOf(request.headers);
  if (bearer?.startsWith(TOKEN_PREFIX)) {
    const user = await userForToken(bearer);
    return user ? serve(request, user) : rpcError(401, "Unknown or expired token.", { "WWW-Authenticate": "Bearer" });
  }
  if (withOAuth) return withOAuth(request);
  return rpcError(401, "Send a personal access token from your Profile page.", { "WWW-Authenticate": "Bearer" });
}
