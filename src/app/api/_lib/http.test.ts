import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AiUnavailableError } from "@/lib/ai/errors";
import { aiErrorResponse, HttpError, readBody, readQuery, requireId, route, routeId } from "./http";

describe("http helpers", () => {
  it("routeId returns 0 for a non-numeric id", async () => {
    expect(await routeId({ params: Promise.resolve({ id: "abc" }) })).toBe(0);
    expect(await routeId({ params: Promise.resolve({ id: "7" }) })).toBe(7);
  });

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
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = route(async () => {
      throw new Error("boom");
    });
    const res = await handler(new Request("http://x/api/a"), undefined);
    expect(res.status).toBe(500);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({ error: "Internal error" });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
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
