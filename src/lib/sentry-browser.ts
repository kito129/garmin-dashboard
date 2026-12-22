type Sdk = typeof import("@sentry/nextjs");

let sdk: Promise<Sdk> | null = null;
// A boundary can catch an error before the init component has run, so a few wait here for the SDK.
const early: unknown[] = [];
const MAX_EARLY = 5;

// Loads the SDK only when the server handed down a DSN, so a stack without GlitchTip ships no Sentry code to the page.
export function initBrowserSentry(dsn: string) {
  if (!dsn || sdk) return;
  sdk = Promise.all([import("@sentry/nextjs"), import("./sentry-options")]).then(([sentry, { sentryOptions }]) => {
    sentry.init({ ...sentryOptions(dsn), tunnel: "/api/monitoring" });
    for (const error of early.splice(0)) sentry.captureException(error);
    return sentry;
  });
}

// An error caught by a boundary never reaches the SDK's global handlers. One with a digest came from the server, which
// has already reported it.
export async function reportBrowserError(error: unknown) {
  if (error instanceof Error && "digest" in error) return;
  if (!sdk) {
    if (early.length < MAX_EARLY) early.push(error);
    return;
  }
  (await sdk).captureException(error);
}
