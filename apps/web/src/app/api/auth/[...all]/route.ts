import { toNextJsHandler } from "better-auth/next-js";
import { isPublicOAuthPath, preflight, withCors } from "@/server/cors";
import { auth } from "@/server/auth";

const handler = toNextJsHandler(auth);

/** MCP clients call the OAuth token endpoints from other origins; sign-in and sessions stay same-origin. */
const corsFor =
  (inner: (request: Request) => Promise<Response>) =>
  async (request: Request) => {
    const response = await inner(request);
    return isPublicOAuthPath(new URL(request.url).pathname) ? withCors(response) : response;
  };

export const GET = corsFor(handler.GET);
export const POST = corsFor(handler.POST);

export function OPTIONS(request: Request) {
  return isPublicOAuthPath(new URL(request.url).pathname) ? preflight() : new Response(null, { status: 204 });
}
