import { existsSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

const repoRoot = path.join(import.meta.dirname, "../..");

// One .env at the repo root serves every workspace package.
const rootEnv = path.join(repoRoot, ".env");
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

// Sent with every response. The policy stops at what cannot break the app: no
// framing (clickjacking), no plugins, no <base> or form hijacking. Script
// sources are not restricted yet; that needs nonces for Next's inline scripts.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
  },
  // Browsers ignore this over plain http, so a self-host on a LAN is unaffected.
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // Self-contained server bundle for the Docker image (see /Dockerfile).
  output: "standalone",
  outputFileTracingRoot: repoRoot,
  transpilePackages: ["@1stplate/db"],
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
