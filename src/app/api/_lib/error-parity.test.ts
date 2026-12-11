import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { components } from "@/lib/contract/rrc-api";
import { type ApiErrorBody, HttpError, readBody, readQuery, route } from "./http";

type ParityCase = {
  name: string;
  request: { method: string; path: string; json?: unknown };
  status: number;
  body: ApiErrorBody;
  next: boolean;
};

// The FastAPI error model and the Next one must stay the same type: tsc fails here if they drift apart.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const sameErrorBody: Same<components["schemas"]["ApiErrorBody"], ApiErrorBody> = true;

const fixture = JSON.parse(readFileSync(new URL("../../../../openapi/error-parity.json", import.meta.url), "utf8")) as {
  cases: ParityCase[];
};

// zod and Pydantic word their messages differently, so these schemas declare Pydantic's "Field required".
const handlers: Record<string, (request: Request, ctx: undefined) => Promise<Response>> = {
  "POST /parity/body": route(async (request) => {
    const body = await readBody(request, z.object({ name: z.string({ error: "Field required" }) }));
    return "response" in body ? body.response : Response.json(body.data);
  }),
  "GET /parity/query": route((request) =>
    Response.json(readQuery(request, z.object({ count: z.string({ error: "Field required" }) }))),
  ),
  "POST /parity/busy": route(() => {
    throw new HttpError(409, "The coach is busy: another AI job", "busy");
  }),
  "GET /parity/hint": route(() => {
    throw new HttpError(503, "Service unavailable", "unavailable", "Try again in a minute.");
  }),
  "GET /parity/crash": route(() => {
    throw new Error("boom");
  }),
};

describe("error parity", () => {
  it("Next handlers match the error parity fixture", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(sameErrorBody).toBe(true);
    const cases = fixture.cases.filter((c) => c.next);
    expect(cases.length).toBeGreaterThan(0);
    for (const c of cases) {
      const key = `${c.request.method} ${c.request.path}`;
      const handler = handlers[key];
      if (!handler) throw new Error(`No Next handler for ${key}`);
      const init: RequestInit = { method: c.request.method };
      if (c.request.json !== undefined) init.body = JSON.stringify(c.request.json);
      const response = await handler(new Request(`http://x${c.request.path}`, init), undefined);
      expect([c.name, response.status]).toStrictEqual([c.name, c.status]);
      expect([c.name, await response.json()]).toStrictEqual([c.name, c.body]);
    }
  });
});
