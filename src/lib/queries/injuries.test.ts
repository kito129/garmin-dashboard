import { describe, expect, it } from "vitest";
import { createDb } from "../db";
import type { ActivitySummary } from "../garmin/types";
import { toActivityRow, upsertActivities } from "../sync/activities";
import { addPain, createInjury, currentInjury, injuryOverview, listPain, updateInjury } from "./injuries";

const run = (id: number, date: string, km: number): ActivitySummary => ({
  activityId: id,
  activityName: `Run ${id}`,
  activityType: { typeKey: "running" },
  startTimeLocal: `${date} 18:00:00`,
  startTimeGMT: `${date} 16:00:00`,
  beginTimestamp: Date.parse(`${date}T16:00:00Z`),
  duration: km * 360,
  movingDuration: km * 360,
  distance: km * 1000,
  activityTrainingLoad: km * 8,
});

describe("injuries", () => {
  it("keeps the history, finds the current injury and ends a resolved one", () => {
    const db = createDb(":memory:");
    const itbs = createInjury(
      { area: "knee", side: "left", kind: "iliotibial band syndrome", startDate: "2026-08-30", status: "returning" },
      db,
    );
    expect(currentInjury(db)?.id).toBe(itbs.id);
    const resolved = updateInjury(itbs.id, { status: "resolved" }, db)!;
    expect(resolved.endDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(currentInjury(db)).toBeNull();
  });

  it("logs pain and reads it newest first", () => {
    const db = createDb(":memory:");
    const i = createInjury({ area: "knee", kind: "ITBS", startDate: "2026-08-30" }, db);
    expect(i.status).toBe("active");
    addPain(i.id, { date: "2026-11-01", during: 2, nextMorning: 1 }, db);
    addPain(i.id, { date: "2026-11-03", during: 4 }, db);
    expect(listPain(i.id, db).map((p) => p.date)).toEqual(["2026-11-03", "2026-11-01"]);
  });

  it("puts the limits together: a returning injury, the runs and the pain", () => {
    const db = createDb(":memory:");
    upsertActivities(
      db,
      [run(1, "2026-10-22", 7.5), run(2, "2026-10-27", 6), run(3, "2026-11-03", 6), run(4, "2026-11-06", 11)].map((a) =>
        toActivityRow(a, 0)!,
      ),
    );
    const i = createInjury(
      { area: "knee", side: "left", kind: "ITBS", startDate: "2026-08-30", status: "returning" },
      db,
    );
    addPain(i.id, { date: "2026-11-07", during: 2, nextMorning: 3 }, db);
    const { injuries, risk } = injuryOverview("2026-11-08", db);
    expect(injuries[0].pain).toHaveLength(1);
    expect(risk.injury?.id).toBe(i.id);
    // 11 km against a longest of 7.5 km in the 30 days before: a big jump while returning.
    expect(risk.signals.find((s) => s.code === "spike")).toMatchObject({ level: "high" });
    expect(risk.limits.longest30M).toBe(11_000);
  });

  it("keeps the end date of a resolved injury when only its notes change, and drops it on reopening", () => {
    const db = createDb(":memory:");
    const i = createInjury({ area: "knee", kind: "ITBS", startDate: "2026-08-30" }, db);
    updateInjury(i.id, { status: "resolved", endDate: "2026-10-22" }, db);
    expect(updateInjury(i.id, { status: "resolved", notes: "all good" }, db)).toMatchObject({
      endDate: "2026-10-22",
      notes: "all good",
    });
    expect(updateInjury(i.id, { status: "returning" }, db)).toMatchObject({ status: "returning", endDate: null });
  });
});
