import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { activities } from "@/lib/db/schema";
import { GET } from "./route";

let dir: string;

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "rrc-references-route-"));
  vi.stubEnv("DATA_DIR", dir);
  const row = (id: number, sport: string, startLocal: string, distanceM: number) => ({
    id,
    typeKey: sport,
    sport,
    startLocal,
    startUtc: Date.parse(startLocal.replace(" ", "T") + "Z"),
    distanceM,
    durationS: 3600,
    raw: {} as never,
    syncedAt: 0,
  });
  getDb()
    .insert(activities)
    .values([
      row(1, "running", "2026-01-01 08:00:00", 10000),
      row(2, "running", "2026-01-02 08:00:00", 21000),
      row(3, "cycling", "2026-01-03 08:00:00", 10000),
    ])
    .run();
});

afterAll(() => {
  vi.unstubAllEnvs();
  fs.rmSync(dir, { recursive: true, force: true });
});

const get = (query: string) => GET(new Request(`http://x/api/activities/references?${query}`), {} as never);
const ids = async (res: Response) => (await res.json()).map((a: { id: number }) => a.id);

describe("/api/activities/references", () => {
  it("GET answers 400 without a sport or with an unknown one", async () => {
    expect((await get("")).status).toBe(400);
    expect((await get("sport=golf")).status).toBe(400);
  });

  it("GET answers 400 on a bad distance, date or id", async () => {
    expect((await get("sport=running&distanceKm=far")).status).toBe(400);
    expect((await get("sport=running&before=soon")).status).toBe(400);
    expect((await get("sport=running&includeId=-2")).status).toBe(400);
  });

  it("GET filters by sport and distance band and keeps includeId", async () => {
    expect(await ids(await get("sport=running&distanceKm=10"))).toEqual([1]);
    expect(await ids(await get("sport=running&distanceKm=10&includeId=2"))).toEqual([2, 1]);
  });

  it("GET accepts multisport and the before date", async () => {
    expect(await ids(await get("sport=multisport"))).toEqual([2, 1]);
    expect(await ids(await get("sport=running&before=2026-01-02"))).toEqual([1]);
  });
});
