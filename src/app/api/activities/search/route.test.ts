import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { activities } from "@/lib/db/schema";
import { GET } from "./route";

let dir: string;

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "rrc-search-route-"));
  vi.stubEnv("DATA_DIR", dir);
  const row = (id: number, sport: string, startLocal: string, name: string) => ({
    id,
    name,
    typeKey: sport,
    sport,
    startLocal,
    startUtc: Date.parse(startLocal.replace(" ", "T") + "Z"),
    distanceM: 1000 * id,
    raw: {} as never,
    syncedAt: 0,
  });
  getDb()
    .insert(activities)
    .values([
      row(1, "running", "2026-01-01 08:00:00", "Easy run"),
      row(2, "running", "2026-02-01 08:00:00", "Tempo"),
      row(3, "cycling", "2026-02-02 08:00:00", "Ride"),
    ])
    .run();
});

afterAll(() => {
  vi.unstubAllEnvs();
  fs.rmSync(dir, { recursive: true, force: true });
});

const get = (query: string) => GET(new Request(`http://x/api/activities/search?${query}`), {} as never);

describe("/api/activities/search", () => {
  it("GET answers 400 on an unknown sport", async () => {
    const res = await get("sports=running,golf");

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: expect.stringContaining("sports") });
  });

  it("GET answers 400 on a bad date, limit or similarTo", async () => {
    expect((await get("from=yesterday")).status).toBe(400);
    expect((await get("limit=lots")).status).toBe(400);
    expect((await get("similarTo=-1")).status).toBe(400);
  });

  it("GET filters by sports, range and text, with limit=none uncapped", async () => {
    const res = await get("sports=running,cycling&from=2026-01-15&q=ING&textAll=true&limit=none");
    const body = await res.json();

    expect(res.status).toBe(200);
    // "ING" is only in the type keys "running" and "cycling", so with textAll both February rows match.
    expect(body.rows.map((a: { id: number }) => a.id)).toEqual([3, 2]);
    expect(body.counts).toEqual({ running: 2, cycling: 1 });
    expect(body.totals).toMatchObject({ count: 2, distance: 5000 });
  });

  it("GET defaults to 20 rows newest first with no params", async () => {
    const body = await (await get("")).json();

    expect(body.total).toBe(3);
    expect(body.rows.map((a: { id: number }) => a.id)).toEqual([3, 2, 1]);
  });

  it("GET with textAll=false keeps the narrow text match", async () => {
    const body = await (await get("q=cycling&textAll=false")).json();

    expect(body.total).toBe(0);
  });
});
