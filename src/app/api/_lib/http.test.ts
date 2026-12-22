import { SpanStatusCode, trace } from "@opentelemetry/api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AiUnavailableError } from "@/lib/ai/errors";
import { aiErrorResponse, HttpError, readBody, readQuery, requireId, route } from "./http";

describe("http helpers", () => {
  it("readBody returns a 400 with the first issue path", async () => {
    const request = new Request("http://x/", { method: "POST", body: "{}" });
    const result = await readBody(request, z.object({ name: z.string() }));
    if (!("response" in result)) throw new Error("expected a response");
    expect(result.response.status).toBe(400);
    expect(((await result.response.json()) as { error: string }).error).toMatch(/^name:/);
  });

  it("aiErrorResponse maps busy to 409 with code", async () => {
    const res = aiErrorResponse(new AiUnavailableError("busy", "busy"));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "busy", code: "busy" });
    expect(aiErrorResponse(new Error("fetch failed")).status).toBe(503);
  });

  it("route turns an HttpError into its JSON body and status", async () => {
    const handler = route(() => {
      throw new HttpError(409, "Busy", "busy");
    });
    const res = await handler(new Request("http://x/api/a"), undefined);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "Busy", code: "busy" });
  });

  it("route turns an unexpected throw into a JSON 500", async () => {
    const handler = route(async () => {
      throw new Error("boom");
    });
    const res = await handler(new Request("http://x/api/a"), undefined);
    expect(res.status).toBe(500);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({ error: "Internal error" });
  });

  it("route maps AiUnavailableError busy to 409", async () => {
    const handler = route(() => {
      throw new AiUnavailableError("busy", "busy");
    });
    const res = await handler(new Request("http://x/api/a"), undefined);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "busy", code: "busy" });
  });

  it("readQuery throws a 400 HttpError naming the field", () => {
    const schema = z.object({ days: z.coerce.number().int() });
    expect(readQuery(new Request("http://x/?days=7"), schema)).toEqual({ days: 7 });
    try {
      readQuery(new Request("http://x/?days=x"), schema);
      throw new Error("expected a throw");
    } catch (e) {
      expect(e).toBeInstanceOf(HttpError);
      expect((e as HttpError).status).toBe(400);
      expect((e as HttpError).message).toMatch(/^days:/);
    }
  });

  it("requireId throws 404 for abc", async () => {
    await expect(requireId({ params: Promise.resolve({ id: "abc" }) })).rejects.toMatchObject({ status: 404 });
    expect(await requireId({ params: Promise.resolve({ id: "7" }) })).toBe(7);
  });
});

describe("route logging", () => {
  let lines: string[];
  const logged = () => lines.map((line) => JSON.parse(line) as Record<string, unknown>);

  beforeEach(() => {
    lines = [];
    vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      lines.push(String(chunk));
      return true;
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it("logs a thrown 4xx as a warning with method, path and status, and nothing else from the request", async () => {
    const handler = route(() => {
      throw new HttpError(409, "Busy", "busy");
    });
    await handler(new Request("http://x/api/a?token=secret", { method: "POST", body: '{"password":"x"}' }), undefined);
    expect(logged()).toEqual([
      { level: "warn", msg: "request failed", method: "POST", path: "/api/a", status: 409, time: expect.any(String) },
    ]);
    expect(lines.join("")).not.toMatch(/secret|password/);
  });

  it("logs a 4xx the handler returns instead of throwing", async () => {
    const handler = route(() => Response.json({ error: "bad" }, { status: 400 }));
    await handler(new Request("http://x/api/b"), undefined);
    expect(logged()).toMatchObject([{ level: "warn", path: "/api/b", status: 400 }]);
  });

  it("logs nothing for a 2xx", async () => {
    await route(() => Response.json({ ok: true }))(new Request("http://x/api/c"), undefined);
    expect(lines).toEqual([]);
  });

  it("logs an unexpected throw as an error and records it on the active span", async () => {
    const span = {
      recordException: vi.fn(),
      setStatus: vi.fn(),
      spanContext: () => ({ traceId: "0af7651916cd43dd8448eb211c80319c", spanId: "b7ad6b7169203331", traceFlags: 1 }),
    };
    vi.spyOn(trace, "getActiveSpan").mockReturnValue(span as never);
    const boom = new Error("boom");
    await route(() => {
      throw boom;
    })(new Request("http://x/api/d"), undefined);
    expect(logged()).toMatchObject([
      { level: "error", path: "/api/d", status: 500, trace_id: "0af7651916cd43dd8448eb211c80319c" },
    ]);
    expect(span.recordException).toHaveBeenCalledWith(boom);
    expect(span.setStatus).toHaveBeenCalledWith({ code: SpanStatusCode.ERROR });
  });
});
