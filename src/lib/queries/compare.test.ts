import { describe, expect, it } from "vitest";
import { createDb } from "../db";
import { activities } from "../db/schema";
import { compareView } from "./compare";

function seed() {
  const db = createDb(":memory:");
  db.insert(activities)
    .values({
      id: 7,
      typeKey: "running",
      sport: "running",
      startLocal: "2026-01-01 08:00:00",
      startUtc: 0,
      distanceM: 10_000,
      durationS: 3000,
      movingS: 3000,
      raw: {} as never,
      syncedAt: 0,
    })
    .run();
  return db;
}

describe("compareView", () => {
  it("compareView uses the first activity's sport and 1000 m splits for running", () => {
    const view = compareView([7], seed())!;
    expect(view.sport).toBe("running");
    expect(view.splitEvery).toBe(1000);
    expect(view.items.map((i) => i.id)).toEqual([7]);
  });

  it("compareView returns null when no id exists", () => {
    expect(compareView([99], createDb(":memory:"))).toBeNull();
  });
});
