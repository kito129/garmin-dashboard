import { trace } from "@opentelemetry/api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { log } from "./log";

const TRACE_ID = "0af7651916cd43dd8448eb211c80319c";
const SPAN_ID = "b7ad6b7169203331";

let lines: string[];

beforeEach(() => {
  lines = [];
  vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    lines.push(String(chunk));
    return true;
  });
});

afterEach(() => vi.restoreAllMocks());

describe("log", () => {
  it("writes one JSON line with level, message and trace ids", () => {
    vi.spyOn(trace, "getActiveSpan").mockReturnValue(
      trace.wrapSpanContext({ traceId: TRACE_ID, spanId: SPAN_ID, traceFlags: 1 }),
    );
    log.warn("sync disabled", { job: "sync" });
    expect(lines).toHaveLength(1);
    expect(lines[0].endsWith("\n")).toBe(true);
    expect(JSON.parse(lines[0])).toEqual({
      level: "warn",
      msg: "sync disabled",
      job: "sync",
      trace_id: TRACE_ID,
      span_id: SPAN_ID,
      time: expect.any(String),
    });
  });

  it("leaves the trace ids out without an active span", () => {
    vi.spyOn(trace, "getActiveSpan").mockReturnValue(undefined);
    log.info("hello");
    const line = JSON.parse(lines[0]);
    expect(line).toEqual({ level: "info", msg: "hello", time: expect.any(String) });
  });

  it("leaves the trace ids out for an invalid span context", () => {
    vi.spyOn(trace, "getActiveSpan").mockReturnValue(
      trace.wrapSpanContext({ traceId: "0".repeat(32), spanId: "0".repeat(16), traceFlags: 0 }),
    );
    log.info("hello");
    expect(JSON.parse(lines[0])).not.toHaveProperty("trace_id");
  });

  it("writes an Error field as its name and message, without the stack", () => {
    log.error("sync failed", { error: new TypeError("boom") });
    const line = JSON.parse(lines[0]);
    expect(line.error).toEqual({ name: "TypeError", message: "boom" });
  });

  it("does not let a field overwrite level, msg or time", () => {
    log.info("real", { level: "fake", msg: "fake", time: "fake" });
    const line = JSON.parse(lines[0]);
    expect(line.level).toBe("info");
    expect(line.msg).toBe("real");
    expect(line.time).not.toBe("fake");
  });
});
