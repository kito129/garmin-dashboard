type Sdk = typeof import("@sentry/nextjs");

let sdk: Promise<Sdk> | null = null;

// Loads the SDK only when the server handed down a DSN, so a stack without GlitchTip ships no Sentry code to the page.
export function initBrowserSentry(dsn: string) {
  if (!dsn || sdk) return;
  sdk = Promise.all([import("@sentry/nextjs"), import("./sentry-options")]).then(([sentry, { sentryOptions }]) => {
    sentry.init({ ...sentryOptions(dsn), tunnel: "/api/monitoring" });
    return sentry;
  });
}

// An error caught by a boundary never reaches the SDK's global handlers. One with a digest came from the server, which
// has already reported it.
export async function reportBrowserError(error: unknown) {
  if (!sdk || (error instanceof Error && "digest" in error)) return;
  (await sdk).captureException(error);
}
