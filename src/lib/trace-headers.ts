import { context, type Context, propagation } from "@opentelemetry/api";

// A copy of the headers with the trace context added, so a rewrite to the api continues the web's trace.
export function withTraceContext(headers: Headers, active: Context = context.active()): Headers {
  const out = new Headers(headers);
  propagation.inject(active, out, { set: (carrier, key, value) => carrier.set(key, value) });
  return out;
}
