import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // DATA_DIR (SQLite + FIT files) is resolved at runtime; the tracer must never copy personal data
  // or raw sources into the standalone output / Docker image.
  outputFileTracingExcludes: {
    "**/*": ["./data/**/*", "./src/**/*"],
  },
};

export default nextConfig;
