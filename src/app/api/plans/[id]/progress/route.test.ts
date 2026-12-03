import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createPlan } from "@/lib/queries/plans";
import { GET } from "./route";

let dir: string;

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "rrc-plan-progress-"));
  vi.stubEnv("DATA_DIR", dir);
});

afterAll(() => {
  vi.unstubAllEnvs();
  fs.rmSync(dir, { recursive: true, force: true });
});

const ctx = (id: number) => ({ params: Promise.resolve({ id: String(id) }) }) as never;

describe("/api/plans/[id]/progress", () => {
  it("answers 404 for an unknown plan", async () => {
    const res = await GET(new Request("http://x/api/plans/9999/progress"), ctx(9999));
    expect(res.status).toBe(404);
  });

  it("returns the span and the six KPIs for a plan", async () => {
    const plan = createPlan({ name: "P", goalId: null, startDate: "2026-03-01", endDate: "2026-06-01" });
    const res = await GET(new Request("http://x/api/plans/1/progress?today=2026-03-10"), ctx(plan.id));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.from).toBe("2026-02-01");
    expect(body.to).toBe("2026-03-10");
    expect(body.kpis).toHaveLength(6);
    expect(body.started).toBe(true);
    const before = await GET(new Request("http://x/api/plans/1/progress?today=2026-02-10"), ctx(plan.id));
    expect((await before.json()).started).toBe(false);
  });

  it("rejects a malformed today", async () => {
    const plan = createPlan({ name: "Q", goalId: null, startDate: "2026-03-01", endDate: "2026-06-01" });
    const res = await GET(new Request("http://x/api/plans/1/progress?today=tomorrow"), ctx(plan.id));
    expect(res.status).toBe(400);
  });
});
