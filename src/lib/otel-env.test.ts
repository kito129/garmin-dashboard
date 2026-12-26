import { describe, expect, it } from "vitest";
import { otelEnabled } from "./otel-env";

describe("otelEnabled", () => {
  it("is off without an OTLP endpoint", () => {
    expect(otelEnabled({})).toBe(false);
  });

  it("is on with the generic endpoint", () => {
    expect(otelEnabled({ OTEL_EXPORTER_OTLP_ENDPOINT: "http://otel-lgtm:4318" })).toBe(true);
  });

  it.each(["TRACES", "LOGS", "METRICS"])("is on with only the %s endpoint", (signal) => {
    expect(otelEnabled({ [`OTEL_EXPORTER_OTLP_${signal}_ENDPOINT`]: "http://backend:4318/v1/x" })).toBe(true);
  });

  it("is off when the SDK is disabled, whatever the endpoints", () => {
    expect(otelEnabled({ OTEL_EXPORTER_OTLP_ENDPOINT: "http://otel-lgtm:4318", OTEL_SDK_DISABLED: "true" })).toBe(
      false,
    );
  });
});
