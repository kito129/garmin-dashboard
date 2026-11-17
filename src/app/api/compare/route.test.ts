import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { activities } from "@/lib/db/schema";
import { GET } from "./route";

let dir: string;

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "rrc-compare-route-"));
  vi.stubEnv("DATA_DIR", dir);
  getDb()
    .insert(activities)
    .values({
      id: 7,
      typeKey: "running",
      sport: "running",
      startLocal: "2026-01-01 08:00:00",
      startUtc: 0,
      raw: {} as never,
      syncedAt: 0,
    })
    .run();
});

afterAll(() => {
  vi.unstubAllEnvs();
  fs.rmSync(dir, { recursive: true, force: true });
});

const get = (ids: string) => GET(new Request(`http://x/api/compare?ids=${ids}`), {} as never);

describe("/api/compare", () => {
  it("GET with no existing id answers 404 JSON", async () => {
    const res = await get("998,999");

    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ error: expect.any(String) });
  });

  it("GET with one existing id answers the compare view", async () => {
    const res = await get("999,7");
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.sport).toBe("running");
    expect(body.items.map((i: { id: number }) => i.id)).toEqual([7]);
  });
});
