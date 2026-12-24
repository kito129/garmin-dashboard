import type { Instrumentation } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === PHASE_PRODUCTION_BUILD) return;
  if (process.env.OTEL_EXPORTER_OTLP_ENDPOINT && process.env.OTEL_SDK_DISABLED !== "true") {
    const { registerOTel } = await import("@vercel/otel");
    const { BatchLogRecordProcessor } = await import("@opentelemetry/sdk-logs");
    const { OTLPLogExporter } = await import("@opentelemetry/exporter-logs-otlp-http");
    registerOTel({
      serviceName: process.env.OTEL_SERVICE_NAME ?? "rrc-web",
      logRecordProcessors: [new BatchLogRecordProcessor({ exporter: new OTLPLogExporter() })],
    });
  }
  if (process.env.SENTRY_DSN) {
    const Sentry = await import("@sentry/nextjs");
    const { sentryOptions } = await import("./lib/sentry-options");
    // The tracer provider stays @vercel/otel's.
    Sentry.init({ ...sentryOptions(process.env.SENTRY_DSN), enableOpenTelemetrySetup: false });
  }
  const { startScheduler } = await import("./lib/sync/scheduler");
  startScheduler();
}

export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { reportRequestError } = await import("./lib/request-error");
  await reportRequestError(error, request, context);
};
