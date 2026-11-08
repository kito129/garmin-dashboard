import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/garmin/day", () => ({ dayDetail: vi.fn().mockRejectedValue(new Error("boom")) }));

import { GET } from "./route";

describe("GET /api/health/day", () => {
  it("a non-Garmin failure answers the generic JSON 500", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await GET(new Request("http://x/api/health/day?date=2026-01-02"), undefined);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Internal error" });
  });
});
