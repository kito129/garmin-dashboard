import { describe, expect, it } from "vitest";
import { createDb } from "../db";
import type { ActivitySummary } from "../garmin/types";
import { saveInsight } from "../queries/insights";
import { toActivityRow, upsertActivities } from "../sync/activities";
import { activitiesWithoutFeedback } from "./auto-feedback";

const run = (id: number, date: string): ActivitySummary => ({
  activityId: id,
  activityName: `Run ${id}`,
  activityType: { typeKey: "running" },
  startTimeLocal: `${date} 18:00:00`,
  startTimeGMT: `${date} 16:00:00`,
  beginTimestamp: Date.parse(`${date}T16:00:00Z`),
  distance: 8000,
  duration: 2700,
});

describe("activitiesWithoutFeedback", () => {
  it("picks recent activities that have no feedback yet, newest first", () => {
    const db = createDb(":memory:");
    upsertActivities(
      db,
      [run(1, "2026-10-18"), run(2, "2026-10-22"), run(3, "2026-10-23"), run(4, "2026-10-24")].map((a) =>
        toActivityRow(a, 0)!,
      ),
    );
    saveInsight({ scope: "activity", ref: "3", content: "x", model: "m", promptVersion: 1, inputHash: "h" }, db);
    expect(activitiesWithoutFeedback(db, "2026-10-24")).toEqual([4, 2]);
  });
});
