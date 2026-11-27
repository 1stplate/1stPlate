import { existsSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

const repoRoot = path.join(import.meta.dirname, "../..");

// One .env at the repo root serves every workspace package.
const rootEnv = path.join(repoRoot, ".env");
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const nextConfig: NextConfig = {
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
