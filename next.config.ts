import { readFileSync } from "node:fs";
import type { NextConfig } from "next";

// package.json is the single source of the version: release-please bumps it, and the vX.Y.Z tag that
// `make deploy` builds from carries the same number.
const { version } = JSON.parse(readFileSync("./package.json", "utf8")) as { version: string };

const nextConfig: NextConfig = {
  output: "standalone",
  env: { NEXT_PUBLIC_APP_VERSION: process.env.VERSION || version },
  // DATA_DIR (SQLite + FIT files) is resolved at runtime; the tracer must never copy personal data
  // or raw sources into the standalone output / Docker image.
  outputFileTracingExcludes: {
    "**/*": ["./data/**/*", "./src/**/*", "./backend/**/*"],
  },
};

export default nextConfig;
