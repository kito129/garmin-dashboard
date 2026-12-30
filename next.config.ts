import { readFileSync } from "node:fs";
import type { NextConfig } from "next";
import { apiRewrites } from "./src/lib/api-rewrites";

// package.json is the single source of the version: release-please bumps it, and the vX.Y.Z tag that
// `make deploy` builds from carries the same number.
const { version } = JSON.parse(readFileSync("./package.json", "utf8")) as { version: string };

// Where the api is. A value turns on user sessions, an empty one keeps the single password and no rewrites. It is
// inlined into the build, so the rewrites and the proxy cannot disagree, and a production image takes it as a build arg.
const apiOrigin = process.env.API_ORIGIN ?? "";

const nextConfig: NextConfig = {
  output: "standalone",
  env: { NEXT_PUBLIC_APP_VERSION: process.env.VERSION || version, API_ORIGIN: apiOrigin },
  // Before the files: some of these paths also have a Next route handler, which knows nothing about users.
  rewrites: async () => ({ beforeFiles: apiRewrites(apiOrigin) }),
  // Longer than the slowest AI call (240 s), so a proxied request is never cut first.
  experimental: { proxyTimeout: 300_000 },
  // DATA_DIR (SQLite + FIT files) is resolved at runtime; the tracer must never copy personal data
  // or raw sources into the standalone output / Docker image.
  outputFileTracingExcludes: {
    "**/*": ["./data/**/*", "./src/**/*", "./backend/**/*"],
  },
};

export default nextConfig;
