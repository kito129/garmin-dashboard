import { readFileSync } from "node:fs";
import type { NextConfig } from "next";
import { apiRewrites } from "./src/lib/api-rewrites";

// package.json is the single source of the version: release-please bumps it, and the vX.Y.Z tag that
// `make deploy` builds from carries the same number.
const { version } = JSON.parse(readFileSync("./package.json", "utf8")) as { version: string };

const nextConfig: NextConfig = {
  output: "standalone",
  env: { NEXT_PUBLIC_APP_VERSION: process.env.VERSION || version },
  // Next writes these into routes-manifest.json at build time, so a production image takes API_ORIGIN as a
  // build arg. An empty value turns the rewrites off.
  rewrites: async () => apiRewrites(process.env.API_ORIGIN ?? "http://api:8000"),
  // Longer than the slowest AI call (240 s), so a proxied request is never cut first.
  experimental: { proxyTimeout: 300_000 },
  // DATA_DIR (SQLite + FIT files) is resolved at runtime; the tracer must never copy personal data
  // or raw sources into the standalone output / Docker image.
  outputFileTracingExcludes: {
    "**/*": ["./data/**/*", "./src/**/*", "./backend/**/*"],
  },
};

export default nextConfig;
