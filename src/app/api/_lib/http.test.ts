import { describe, expect, it } from "vitest";
import { z } from "zod";
import { AiUnavailableError } from "@/lib/ai/errors";
import { aiErrorResponse, readBody, routeId } from "./http";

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
});
