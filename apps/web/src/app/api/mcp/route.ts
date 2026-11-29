import { preflight, withCors } from "@/server/cors";
import { mcpEndpoint } from "@/server/mcp-endpoint";

// The MCP server for AI coaches. Stateless: every message is its own POST.
const handler = async (request: Request) => withCors(await mcpEndpoint(request));

export const POST = handler;
export const GET = handler;
export const DELETE = handler;
export const OPTIONS = preflight;
