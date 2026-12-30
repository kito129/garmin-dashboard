import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const DSN = "http://key@glitchtip.internal:8000/3";

const envelope = (dsn: string | undefined) =>
  new Request("http://localhost/api/monitoring", {
    method: "POST",
    body: `${JSON.stringify({ event_id: "abc", ...(dsn ? { dsn } : {}) })}\n{"type":"event"}\n{"message":"hi"}`,
  });

describe("monitoring tunnel", () => {
  const upstream = vi.fn<typeof fetch>();

  beforeEach(() => {
    upstream.mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", upstream);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    upstream.mockReset();
  });

  it("answers 404 when no DSN is configured", async () => {
    vi.stubEnv("SENTRY_DSN", "");
    const res = await POST(envelope(DSN), undefined);
    expect(res.status).toBe(404);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("rejects an envelope for another DSN", async () => {
    vi.stubEnv("SENTRY_DSN", DSN);
    const res = await POST(envelope("http://key@evil.example:8000/3"), undefined);
    expect(res.status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("rejects an envelope for another project of the same host", async () => {
    vi.stubEnv("SENTRY_DSN", DSN);
    const res = await POST(envelope("http://key@glitchtip.internal:8000/4"), undefined);
    expect(res.status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("rejects an envelope without a DSN or with an unreadable header", async () => {
    vi.stubEnv("SENTRY_DSN", DSN);
    const garbage = new Request("http://localhost/api/monitoring", { method: "POST", body: "not json\n{}" });
    expect((await POST(envelope(undefined), undefined)).status).toBe(400);
    expect((await POST(garbage, undefined)).status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("forwards an envelope for the configured DSN to its project and returns the upstream status", async () => {
    vi.stubEnv("SENTRY_DSN", DSN);
    upstream.mockResolvedValue(new Response("{}", { status: 202 }));
    const request = envelope(DSN);
    const body = await request.clone().text();
    const res = await POST(request, undefined);
    expect(res.status).toBe(202);
    expect(upstream).toHaveBeenCalledTimes(1);
    const [url, init] = upstream.mock.calls[0]!;
    expect(url).toBe("http://glitchtip.internal:8000/api/3/envelope/");
    expect(init?.method).toBe("POST");
    expect(Buffer.from(init?.body as ArrayBuffer).toString()).toBe(body);
  });

  it("rejects an envelope with another key of the same project", async () => {
    vi.stubEnv("SENTRY_DSN", DSN);
    const res = await POST(envelope("http://forged@glitchtip.internal:8000/3"), undefined);
    expect(res.status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("forwards with the project key, which GlitchTip does not read from the envelope", async () => {
    vi.stubEnv("SENTRY_DSN", DSN);
    await POST(envelope(DSN), undefined);
    const [, init] = upstream.mock.calls[0]!;
    expect(new Headers(init?.headers).get("x-sentry-auth")).toBe("Sentry sentry_version=7, sentry_key=key");
  });

  it("answers 502 when GlitchTip cannot be reached", async () => {
    vi.stubEnv("SENTRY_DSN", DSN);
    upstream.mockRejectedValue(new TypeError("fetch failed"));
    const res = await POST(envelope(DSN), undefined);
    expect(res.status).toBe(502);
  });
});
