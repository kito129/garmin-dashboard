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
              // Matches the alias and relative forms alike: @/lib/db, ../db (from lib/forms), ../../lib/db.
              regex:
                "^(?:@/lib/|(?:\\.\\./)+(?:lib/)?)(?:db|queries|analysis|sync|jobs|garmin|backup|auth|status|env|ai/(?!(?:languages|client-errors|tool-labels)$)[^/]+)(?:/|$)|^@/app/api/",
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
    "src/lib/contract/rrc-api.d.ts",
    // FastAPI backend: ruff lints it.
    "backend/**",
    // Output of npm run e2e.
    "playwright-report/**",
    "test-results/**",
  ]),
]);

export default eslintConfig;
