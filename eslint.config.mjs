import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Vendored MapLibre worker, copied by scripts/copy-maplibre-worker.mjs.
    "public/maplibre/**",
    // Generated from the OpenAPI spec.
    "src/lib/garmin/schema.d.ts",
  ]),
]);

export default eslintConfig;
