import type { Instrumentation } from "next";
import { log } from "@/lib/log";

type Args = Parameters<Instrumentation.onRequestError>;

// Next calls this for every error it catches while serving a request. The digest is the id the browser shows, so the
// log line is how an error page is traced back to its cause.
export async function reportRequestError(error: Args[0], request: Args[1], context: Args[2]) {
  const digest =
    typeof error === "object" && error !== null && "digest" in error && typeof error.digest === "string"
      ? error.digest
      : undefined;
  log.error("render failed", {
    digest,
    method: request.method,
    path: request.path.split("?")[0],
    route: context.routePath,
    type: context.routeType,
    error,
  });
  if (!process.env.SENTRY_DSN) return;
  const { captureRequestError } = await import("@sentry/nextjs");
  // Headers carry the session cookie, so none go out.
  captureRequestError(error, { ...request, headers: {} }, context);
}
