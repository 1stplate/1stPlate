import { api } from "@/server/api";
import { openApiSpec } from "@/server/openapi";

let spec: ReturnType<typeof openApiSpec> | undefined;

/** The API description (OpenAPI 3.1), public so tools and the website can read it. */
export function GET(request: Request) {
  spec ??= openApiSpec(api.routes, process.env.BETTER_AUTH_URL ?? new URL(request.url).origin);
  return Response.json(spec, { headers: { "access-control-allow-origin": "*", "cache-control": "public, max-age=300" } });
}
