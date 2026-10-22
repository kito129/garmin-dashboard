import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createDb } from "./index";
import { activities, activityFit } from "./schema";

const row = {
  id: 24816676567,
  name: "Morning run",
  typeKey: "running",
  sport: "running",
  startLocal: "2026-10-22 18:11:54",
  startUtc: 1792685514000,
  distanceM: 7463.93,
  raw: { activityId: 24816676567, activityName: "Morning run" },
  syncedAt: 1,
};

describe("database", () => {
  it("applies migrations and round-trips an activity with ids above 2^31", () => {
    const db = createDb(":memory:");
    db.insert(activities).values(row).run();

    const [saved] = db.select().from(activities).where(eq(activities.id, row.id)).all();
    expect(saved.id).toBe(24816676567);
    expect(saved.favorite).toBe(false);
    expect(saved.fitStatus).toBe("pending");
    expect(saved.raw).toEqual(row.raw);
  });

  it("stores streams as a blob and removes FIT data together with the activity", () => {
    const db = createDb(":memory:");
    db.insert(activities).values(row).run();
    db.insert(activityFit)
      .values({ activityId: row.id, streams: Buffer.from([1, 2, 3]), laps: [{ i: 1 }], parsedAt: 2 })
      .run();

    const [fit] = db.select().from(activityFit).all();
    expect(fit.streams).toEqual(Buffer.from([1, 2, 3]));
    expect(fit.laps).toEqual([{ i: 1 }]);

    db.delete(activities).where(eq(activities.id, row.id)).run();
    expect(db.select().from(activityFit).all()).toHaveLength(0);
  });
});
