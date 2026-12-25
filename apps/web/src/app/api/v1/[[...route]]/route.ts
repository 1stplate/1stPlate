import { handle } from "hono/vercel";
import { hostAllowed } from "@/lib/allowed-hosts";
import { api } from "@/server/api";

const answer = handle(api);

// Checked here as well as in the proxy, which uploads skip. Calls made inside
// the server, by the MCP tools and the coach, don't come this way.
const handler = (request: Request) =>
  hostAllowed(request.headers.get("host")) ? answer(request) : new Response("Unknown host", { status: 421 });

export { handler as GET, handler as POST, handler as PUT, handler as PATCH, handler as DELETE };
