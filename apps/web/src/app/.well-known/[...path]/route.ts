import { oauthProviderAuthServerMetadata, oauthProviderOpenIdConfigMetadata } from "@better-auth/oauth-provider";
import { auth } from "@/server/auth";
import { preflight, withCors } from "@/server/cors";
import { mcpResource } from "@/server/mcp-config";

/**
 * OAuth discovery for MCP clients: where to sign in, and which server
 * protects /api/mcp. Only on instances where OAuth is on (see mcp-config).
 */
const on = mcpResource() !== null;
const authServer = on ? oauthProviderAuthServerMetadata(auth) : null;
const openId = on ? oauthProviderOpenIdConfigMetadata(auth) : null;

export async function GET(request: Request, ctx: { params: Promise<{ path: string[] }> }) {
  return withCors(await discovery(request, ctx));
}

export const OPTIONS = preflight;

async function discovery(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const [first] = (await params).path;
  if (on && first === "oauth-protected-resource") return auth.handler(request);
  if (authServer && first === "oauth-authorization-server") return authServer(request);
  if (openId && first === "openid-configuration") return openId(request);
  return new Response("Not found", { status: 404 });
}
