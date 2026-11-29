import { mcpEndpoint } from "@/server/mcp-endpoint";

// The MCP server for AI coaches. Stateless: every message is its own POST.
export const POST = mcpEndpoint;
export const GET = mcpEndpoint;
export const DELETE = mcpEndpoint;
