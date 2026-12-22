import { propagation, ROOT_CONTEXT, trace } from "@opentelemetry/api";
import { W3CTraceContextPropagator } from "@opentelemetry/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { withTraceContext } from "./trace-headers";

const TRACE_ID = "0af7651916cd43dd8448eb211c80319c";
const SPAN_ID = "b7ad6b7169203331";

beforeEach(() => propagation.setGlobalPropagator(new W3CTraceContextPropagator()));
afterEach(() => propagation.disable());

describe("withTraceContext", () => {
  it("adds a traceparent for the span in the given context and keeps the other headers", () => {
    const span = trace.wrapSpanContext({ traceId: TRACE_ID, spanId: SPAN_ID, traceFlags: 1 });
    const headers = withTraceContext(new Headers({ cookie: "a=b" }), trace.setSpan(ROOT_CONTEXT, span));
    expect(headers.get("traceparent")).toBe(`00-${TRACE_ID}-${SPAN_ID}-01`);
    expect(headers.get("cookie")).toBe("a=b");
  });

  it("adds nothing without an active span", () => {
    expect(withTraceContext(new Headers(), ROOT_CONTEXT).has("traceparent")).toBe(false);
  });

  it("does not change the headers it was given", () => {
    const original = new Headers();
    const span = trace.wrapSpanContext({ traceId: TRACE_ID, spanId: SPAN_ID, traceFlags: 1 });
    withTraceContext(original, trace.setSpan(ROOT_CONTEXT, span));
    expect(original.has("traceparent")).toBe(false);
  });
});
