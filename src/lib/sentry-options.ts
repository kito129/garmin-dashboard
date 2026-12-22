import type { BrowserOptions } from "@sentry/nextjs";

// The SDK collects everything it can by default. Bodies, cookies, headers and query strings can carry health values and
// tokens, and so can the local variables in a stack trace, so each category is off. Tracing stays off too:
// @vercel/otel is the only tracer.
export function sentryOptions(dsn: string): Pick<BrowserOptions, "dsn" | "release" | "dataCollection"> {
  return {
    dsn,
    release: process.env.NEXT_PUBLIC_APP_VERSION,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false,
    },
  };
}
