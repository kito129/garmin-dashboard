import { describe, expect, it } from "vitest";
import { createDb } from "../db";
import { activities } from "../db/schema";
import { runRows } from "./analysis";

type Seed = { id: number; typeKey: string; sport: string; startLocal: string; raw?: Record<string, unknown> };

function seed(rows: Seed[]) {
  const db = createDb(":memory:");
  for (const r of rows) {
    db.insert(activities)
      .values({
        id: r.id,
        typeKey: r.typeKey,
        sport: r.sport,
        startLocal: r.startLocal,
        startUtc: Date.parse(r.startLocal.replace(" ", "T") + "Z"),
        distanceM: 10000,
        movingS: 3000,
        raw: (r.raw ?? {}) as never,
        syncedAt: 0,
      })
      .run();
  }
  return db;
}

describe("runRows", () => {
  const db = seed([
    {
      id: 3,
      typeKey: "trail_running",
      sport: "running",
      startLocal: "2026-03-05 08:00:00",
      raw: { avgStrideLength: 112, differenceBodyBattery: -9, hrTimeInZone_1: 60, hrTimeInZone_3: 120 },
    },
    { id: 2, typeKey: "cycling", sport: "cycling", startLocal: "2026-03-03 08:00:00" },
    { id: 1, typeKey: "running", sport: "running", startLocal: "2026-03-01 08:00:00" },
  ]);

  it("returns the runs oldest first and not the ride", () => {
    expect(runRows(db).map((r) => r.id)).toEqual([1, 3]);
  });

  it("reads raw fields: stride in metres, body battery, zones", () => {
    const [road, trail] = runRows(db);
    expect(trail.strideM).toBeCloseTo(1.12);
    expect(trail.bodyBatteryDelta).toBe(-9);
    expect(trail.zoneS).toEqual([60, 0, 120, 0, 0]);
    expect(road.strideM).toBeNull();
    expect(road.zoneS).toBeNull();
    expect(road.distanceM).toBe(10000);
  });
});
