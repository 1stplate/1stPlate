import { type NextRequest, NextResponse } from "next/server";
import { adminOrigin } from "@/lib/admin-origin";

const isAdminPath = (pathname: string) => pathname === "/admin" || pathname.startsWith("/admin/");
/** Pages, not the API, Next.js internals or files (icon.svg, favicon.ico). */
const isPage = (pathname: string) => !pathname.startsWith("/api/") && !pathname.startsWith("/_next/") && !/\.[^/]+$/.test(pathname);

/**
 * ALLOWED_HOSTS (comma-separated host:port values) refuses any other Host
 * header. The desktop app sets it, so a web page that points its own domain
 * at 127.0.0.1 (DNS rebinding) can't reach the app on this computer.
 */
const allowedHosts = process.env.ALLOWED_HOSTS?.split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);

/**
 * Host routing for the admin area. With ADMIN_URL set, its host serves the
 * /admin pages at its root (admin.example.com/users → /admin/users) and the
 * app's own host stops serving /admin. Without it, /admin is an ordinary path.
 *
 * This only decides where pages live; the admin layout and the API check who
 * is allowed in.
 */
export function proxy(request: NextRequest) {
  if (allowedHosts?.length && !allowedHosts.includes(request.headers.get("host")?.toLowerCase() ?? "")) {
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
  // Everything but built assets, so the host check covers the API too.
  matcher: ["/((?!_next/static/|_next/image).*)"],
};
