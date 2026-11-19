import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Client code must not import server modules, as a value or as a type.
  {
    files: ["src/app/(app)/**", "src/components/**", "src/hooks/**", "src/lib/forms/**"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@/lib/db",
                "@/lib/queries",
                "@/lib/sync",
                "@/lib/jobs",
                "@/lib/garmin",
                "@/lib/backup",
                "@/lib/auth",
                "@/lib/status",
                "@/lib/env",
                "@/app/api/*",
                "@/lib/ai/*",
                "!@/lib/ai/languages",
                "!@/lib/ai/client-errors",
                "!@/lib/ai/tool-labels",
              ],
              message: "Client code takes types from @/lib/contract and data from src/hooks.",
            },
          ],
        },
      ],
    },
  },
  // Last: turns off the style rules Prettier already owns.
  prettier,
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
