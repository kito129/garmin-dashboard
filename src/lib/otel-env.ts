const ENDPOINTS = [
  "OTEL_EXPORTER_OTLP_ENDPOINT",
  "OTEL_EXPORTER_OTLP_TRACES_ENDPOINT",
  "OTEL_EXPORTER_OTLP_LOGS_ENDPOINT",
  "OTEL_EXPORTER_OTLP_METRICS_ENDPOINT",
];

// OTLP export is on when any endpoint is set, the generic one or one per signal, unless the SDK is disabled.
export function otelEnabled(env: Record<string, string | undefined>): boolean {
  return env.OTEL_SDK_DISABLED !== "true" && ENDPOINTS.some((name) => Boolean(env[name]));
}
