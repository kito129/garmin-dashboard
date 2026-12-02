import { beforeEach, describe, expect, it, vi } from "vitest";
import { runAnalysis } from "@/lib/queries/analysis";
import { GET } from "./route";

vi.mock("@/lib/queries/analysis", () => ({ runAnalysis: vi.fn(() => ({})) }));

const get = (query: string) => GET(new Request(`http://x/api/analysis?${query}`), undefined);
const lastParams = () => vi.mocked(runAnalysis).mock.calls.at(-1)![0];

describe("/api/analysis", () => {
  beforeEach(() => vi.mocked(runAnalysis).mockClear());

  it("bins distances by 2 km unless told otherwise", async () => {
    await get("to=2026-03-31&run=all");
    expect(lastParams().binKm).toBe(2);
  });

  it("reads the bin width as a number", async () => {
    await get("to=2026-03-31&run=all&binKm=5");
    expect(lastParams().binKm).toBe(5);
  });

  it("rejects a width that is not offered", async () => {
    expect((await get("to=2026-03-31&run=all&binKm=3")).status).toBe(400);
  });
});
