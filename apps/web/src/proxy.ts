import { type NextRequest, NextResponse } from "next/server";
import { adminOrigin } from "@/lib/admin-origin";

const isAdminPath = (pathname: string) => pathname === "/admin" || pathname.startsWith("/admin/");

/**
 * Host routing for the admin area. With ADMIN_URL set, its host serves the
 * /admin pages at its root (admin.example.com/users → /admin/users) and the
 * app's own host stops serving /admin. Without it, /admin is an ordinary path.
 *
 * This only decides where pages live; the admin layout and the API check who
 * is allowed in.
 */
export function proxy(request: NextRequest) {
  const admin = adminOrigin();
  if (!admin) return NextResponse.next();
  const { pathname } = request.nextUrl;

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
  // Pages only: the API, Next.js internals and files (icon.svg, favicon.ico) pass straight through.
  matcher: ["/((?!api/|_next/|.*\\.[^/]+$).*)"],
};
