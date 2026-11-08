import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createPlan, getPlan } from "@/lib/queries/plans";
import { DELETE, PATCH } from "./route";

let dir: string;

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "rrc-plan-route-"));
  vi.stubEnv("DATA_DIR", dir);
});

afterAll(() => {
  vi.unstubAllEnvs();
  fs.rmSync(dir, { recursive: true, force: true });
});

const ctx = (id: number) => ({ params: Promise.resolve({ id: String(id) }) }) as never;
const input = (name: string) => ({ name, goalId: null, startDate: "2026-01-01", endDate: "2026-03-01" });

describe("/api/plans/[id]", () => {
  it("PATCH status active activates the plan and archives the previous one", async () => {
    const a = createPlan(input("A"));
    const b = createPlan(input("B"));
    await PATCH(new Request("http://x", { method: "PATCH", body: JSON.stringify({ status: "active" }) }), ctx(b.id));
    const res = await PATCH(
      new Request("http://x", { method: "PATCH", body: JSON.stringify({ status: "active" }) }),
      ctx(a.id),
    );

    expect(res.status).toBe(200);
    expect(getPlan(a.id)?.status).toBe("active");
    expect(getPlan(b.id)?.status).toBe("archived");
  });

  it("DELETE answers 204 with no body", async () => {
    const p = createPlan(input("C"));
    const res = await DELETE(new Request("http://x", { method: "DELETE" }), ctx(p.id));

    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
    expect(getPlan(p.id)).toBeNull();
  });
});
