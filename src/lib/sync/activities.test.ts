import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createDb } from "../db";
import { activities } from "../db/schema";
import type { ActivitySummary } from "../garmin/types";
import { syncActivities, toActivityRow, type FetchPage } from "./activities";
import { getState } from "../queries/sync-state";

function summary(id: number, day: number, extra: Partial<ActivitySummary> = {}): ActivitySummary {
  const date = `2026-10-${String(day).padStart(2, "0")}`;
  return {
    activityId: id,
    activityName: `Run ${id}`,
    activityType: { typeId: 1, typeKey: "running", parentTypeId: 17 },
    startTimeLocal: `${date} 18:00:00`,
    startTimeGMT: `${date} 16:00:00`,
    beginTimestamp: Date.parse(`${date}T16:00:00Z`),
    distance: 10_000,
    duration: 3000,
    averageRunningCadenceInStepsPerMinute: 170,
    ...extra,
  };
}

// Serves `all` newest-first like Garmin, honoring start/limit/startDate.
function fakeGarmin(all: ActivitySummary[]) {
  const calls: Parameters<FetchPage>[0][] = [];
  const fetchPage: FetchPage = async (query) => {
    calls.push(query);
    const sorted = [...all]
      .filter((a) => !query.startDate || a.startTimeLocal!.slice(0, 10) >= query.startDate)
      .sort((a, b) => b.beginTimestamp! - a.beginTimestamp!);
    return sorted.slice(query.start, query.start + query.limit);
  };
  return { fetchPage, calls };
}

describe("toActivityRow", () => {
  it("maps typed columns, sport group and cadence", () => {
    const row = toActivityRow(summary(1, 5, { activityType: { typeKey: "paddelball" } }), 99)!;
    expect(row.sport).toBe("racket");
    expect(row.startUtc).toBe(Date.parse("2026-10-05T16:00:00Z"));
    expect(row.avgCadence).toBe(170);
    expect(row.fitStatus).toBe("pending");
    expect(row.syncedAt).toBe(99);
  });

  it("falls back to startTimeGMT and marks manual activities as having no FIT", () => {
    const row = toActivityRow(summary(1, 5, { beginTimestamp: undefined, manualActivity: true }), 0)!;
    expect(row.startUtc).toBe(Date.parse("2026-10-05T16:00:00Z"));
    expect(row.fitStatus).toBe("missing");
  });

  it("skips summaries without id, type or start time", () => {
    expect(toActivityRow(summary(1, 5, { activityType: undefined }), 0)).toBeNull();
    expect(toActivityRow(summary(1, 5, { startTimeLocal: undefined }), 0)).toBeNull();
  });
});

describe("syncActivities", () => {
  it("backfills every page on the first run", async () => {
    const db = createDb(":memory:");
    const garmin = fakeGarmin(Array.from({ length: 7 }, (_, i) => summary(i + 1, i + 1)));

    const result = await syncActivities(db, { fetchPage: garmin.fetchPage, pageSize: 3, now: 42 });

    expect(result).toEqual({ fetched: 7, created: 7, skipped: 0, since: null });
    expect(garmin.calls.map((c) => c.start)).toEqual([0, 3, 6]);
    expect(getState(db, "activities_synced_at")).toBe("42");
  });

  it("then only re-reads a 30-day window and keeps the FIT status of updated rows", async () => {
    const db = createDb(":memory:");
    const all = [summary(1, 1), summary(2, 20)];
    await syncActivities(db, { fetchPage: fakeGarmin(all).fetchPage });
    db.update(activities).set({ fitStatus: "done" }).where(eq(activities.id, 2)).run();

    all[1] = summary(2, 20, { activityName: "Renamed" });
    all.push(summary(3, 22));
    const garmin = fakeGarmin(all);
    const result = await syncActivities(db, { fetchPage: garmin.fetchPage });

    expect(garmin.calls[0].startDate).toBe("2026-09-20");
    expect(result.created).toBe(1);
    const renamed = db.select().from(activities).where(eq(activities.id, 2)).get()!;
    expect(renamed.name).toBe("Renamed");
    expect(renamed.fitStatus).toBe("done");
  });

  it("re-reads everything when asked for a full sync", async () => {
    const db = createDb(":memory:");
    await syncActivities(db, { fetchPage: fakeGarmin([summary(1, 1)]).fetchPage });
    const garmin = fakeGarmin([summary(1, 1)]);
    await syncActivities(db, { fetchPage: garmin.fetchPage, full: true });
    expect(garmin.calls[0].startDate).toBeUndefined();
  });
});
