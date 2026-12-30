import { hostAllowed } from "@/lib/allowed-hosts";
import { preflight, withCors } from "@/server/cors";
import { mcpEndpoint } from "@/server/mcp-endpoint";

// The MCP server for AI coaches. Stateless: every message is its own POST.
// Photos can be too large for proxy.ts, which checks the host elsewhere, so it's checked here.
const handler = async (request: Request) =>
  hostAllowed(request.headers.get("host")) ? withCors(await mcpEndpoint(request)) : new Response("Unknown host", { status: 421 });

export const POST = handler;
export const GET = handler;
export const DELETE = handler;
export const OPTIONS = preflight;
