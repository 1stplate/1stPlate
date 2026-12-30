import { type NextRequest, NextResponse } from "next/server";
import { adminOrigin } from "@/lib/admin-origin";
import { hostAllowed } from "@/lib/allowed-hosts";

const isAdminPath = (pathname: string) => pathname === "/admin" || pathname.startsWith("/admin/");
/** Pages, not the API, Next.js internals or files (icon.svg, favicon.ico). */
const isPage = (pathname: string) => !pathname.startsWith("/api/") && !pathname.startsWith("/_next/") && !/\.[^/]+$/.test(pathname);

/**
 * Host routing for the admin area. With ADMIN_URL set, its host serves the
 * /admin pages at its root (admin.example.com/users → /admin/users) and the
 * app's own host stops serving /admin. Without it, /admin is an ordinary path.
 *
 * This only decides where pages live; the admin layout and the API check who
 * is allowed in.
 */
export function proxy(request: NextRequest) {
  if (!hostAllowed(request.headers.get("host"))) {
    return new NextResponse("Unknown host", { status: 421 });
  }
  const admin = adminOrigin();
  const { pathname } = request.nextUrl;
  if (!admin || !isPage(pathname)) return NextResponse.next();

  if (request.headers.get("host") === admin.host) {
    if (isAdminPath(pathname)) return NextResponse.next();
    const url = request.nextUrl.clone();
    url.pathname = pathname === "/" ? "/admin" : `/admin${pathname}`;
    return NextResponse.rewrite(url);
  }

  if (isAdminPath(pathname)) return new NextResponse(null, { status: 404 });
  return NextResponse.next();
}

export const config = {
  // Everything but built assets and uploads. Next.js cuts bodies that pass
  // through here at 10 MB; the API and MCP routes check the host themselves.
  matcher: ["/((?!_next/static/|_next/image|api/mcp$|api/v1/(?:photos|import|scan/label|scan/meal|strength/reviews)$).*)"],
};
