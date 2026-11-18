import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { activities } from "@/lib/db/schema";
import { GET } from "./route";

let dir: string;

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "rrc-best-efforts-route-"));
  vi.stubEnv("DATA_DIR", dir);
  getDb()
    .insert(activities)
    .values({
      id: 7,
      typeKey: "running",
      sport: "running",
      startLocal: "2026-01-01 08:00:00",
      startUtc: 0,
      raw: { fastestSplit_5000: 1500 } as never,
      syncedAt: 0,
    })
    .run();
});

afterAll(() => {
  vi.unstubAllEnvs();
  fs.rmSync(dir, { recursive: true, force: true });
});

const get = (query: string) => GET(new Request(`http://x/api/activities/best-efforts?${query}`), {} as never);

describe("/api/activities/best-efforts", () => {
  it("GET answers 400 on a bad date", async () => {
    const res = await get("from=yesterday&to=2026-02-01");

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: expect.stringContaining("from") });
  });

  it("GET answers 400 without to", async () => {
    expect((await get("from=2026-01-01")).status).toBe(400);
  });

  it("GET answers the best efforts from the earliest run when from is omitted", async () => {
    const res = await get("to=2026-02-01");
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.window).toEqual({ from: "2026-01-01", to: "2026-02-01" });
    expect(body.rows[0].effort.key).toBe("best5k");
    expect(body.bests.find((b: { key: string }) => b.key === "best5k").best.id).toBe(7);
  });
});
