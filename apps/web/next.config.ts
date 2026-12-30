import { existsSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

const repoRoot = path.join(import.meta.dirname, "../..");

// One .env at the repo root serves every workspace package.
const rootEnv = path.join(repoRoot, ".env");
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const dev = process.env.NODE_ENV === "development";

// Everything the app loads comes from its own origin (fonts are bundled at
// build time), so nothing else is allowed: no scripts, styles, images, fonts
// or connections from or to other hosts, no framing, no plugins, no <base> or
// form hijacking. WebAssembly is allowed for the barcode reader, whose code is
// served from public/zxing. Inline scripts and styles stay allowed: Next.js and the theme
// boot script use them, and forbidding them needs per-request nonces, which
// rule out the prerendered page shells. `next dev` also needs eval and its
// hot-reload socket. A feature that loads something from another host has to
// add that host here.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self' data:",
  `connect-src 'self'${dev ? " ws: wss:" : ""}`,
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

// Sent with every response.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  // Browsers ignore this over plain http, so a self-host on a LAN is unaffected.
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Browsers check for a new service worker on each visit; don't let a cache answer for it.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
    ];
  },
  // Self-contained server bundle for the Docker image (see /Dockerfile).
  output: "standalone",
  outputFileTracingRoot: repoRoot,
  transpilePackages: ["@1stplate/db", "@1stplate/fitness-md"],
  cacheComponents: true,
  partialPrefetching: true,
  // Training screens moved under /fitness when the app split into areas; keep old links working.
  redirects() {
    return [
      ...["workout", "history", "routines", "exercises"].flatMap((section) => [
        { source: `/${section}`, destination: `/fitness/${section}`, permanent: false },
        { source: `/${section}/:path*`, destination: `/fitness/${section}/:path*`, permanent: false },
      ]),
      { source: "/settings", destination: "/profile", permanent: false },
      // Recovery was renamed Readiness.
      { source: "/recovery", destination: "/readiness", permanent: false },
      { source: "/recovery/:path*", destination: "/readiness/:path*", permanent: false },
      // People moved from Profile to Coach.
      { source: "/profile/people", destination: "/coach/people", permanent: false },
      { source: "/profile/people/:path*", destination: "/coach/people/:path*", permanent: false },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
