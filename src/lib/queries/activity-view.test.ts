import { describe, expect, it } from "vitest";
import { createDb } from "../db";
import { activities } from "../db/schema";
import { activityView } from "./activity-view";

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
      raw: { fastestSplit_1000: 270, fastestSplit_5000: 1400, description: "Easy loop" } as never,
      syncedAt: 0,
    })
    .run();
  return db;
}

describe("activityView", () => {
  it("activityView returns null for an unknown id", () => {
    expect(activityView(99, createDb(":memory:"))).toBeNull();
  });

  it("activityView lists Distance and Moving time stats and running best efforts", () => {
    const view = activityView(7, seed())!;
    expect(view.stats.map((s) => s.label)).toEqual(expect.arrayContaining(["Distance", "Moving time"]));
    expect(view.bestEfforts).toEqual([
      { label: "1 km", seconds: 270, meters: 1000 },
      { label: "5 km", seconds: 1400, meters: 5000 },
    ]);
    expect(view.description).toBe("Easy loop");
    expect(view.similarIds).toEqual([]);
  });

  it("activityView does not send raw, syncedAt or fitError", () => {
    const { activity } = activityView(7, seed())!;
    expect(activity).not.toHaveProperty("raw");
    expect(activity).not.toHaveProperty("syncedAt");
    expect(activity).not.toHaveProperty("fitError");
    expect(activity.id).toBe(7);
  });
});
