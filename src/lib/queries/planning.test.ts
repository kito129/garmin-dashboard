import { describe, expect, it } from "vitest";
import { createDb } from "../db";
import type { ActivitySummary } from "../garmin/types";
import { toActivityRow, upsertActivities } from "../sync/activities";
import { planWeek, resolveWorkout } from "./planning";
import { createPlan, createWorkout } from "./plans";

const activity = (id: number, date: string, typeKey: string, minutes: number, extra: Partial<ActivitySummary> = {}): ActivitySummary => ({
  activityId: id,
  activityName: `${typeKey} ${id}`,
  activityType: { typeKey },
  startTimeLocal: `${date} 18:00:00`,
  startTimeGMT: `${date} 16:00:00`,
  beginTimestamp: Date.parse(`${date}T16:00:00Z`),
  duration: minutes * 60,
  movingDuration: minutes * 60,
  distance: 8000,
  activityTrainingLoad: 80,
  trainingEffectLabel: "AEROBIC_BASE",
  ...extra,
});

describe("planWeek", () => {
  it("lays out a Monday-to-Sunday week with matches, states, unplanned activities and totals", () => {
    const db = createDb(":memory:");
    upsertActivities(db, [activity(1, "2026-10-27", "running", 50), activity(2, "2026-10-31", "paddelball", 90, { distance: 900 })].map((a) => toActivityRow(a, 0)!));
    const plan = createPlan({ name: "Base", startDate: "2026-10-26", endDate: "2026-12-20" }, db);
    const base = { sport: "running" as const, intensity: "low" as const, fixed: false, status: "planned" as const };
    createWorkout(plan.id, { ...base, date: "2026-10-27", kind: "easy", title: "Easy", durationS: 2700 }, db);
    createWorkout(plan.id, { ...base, date: "2026-10-29", kind: "intervals", title: "Intervals", durationS: 3300, intensity: "high" }, db);
    createWorkout(plan.id, { ...base, date: "2026-11-01", kind: "long", title: "Long", durationS: 5400 }, db);

    const week = planWeek(plan.id, "2026-10-29", "2026-10-30", db);
    expect(week.weekStart).toBe("2026-10-26");
    expect(week.days).toHaveLength(7);
    const states = week.days.flatMap((d) => d.workouts.map((w) => [w.title, w.state, w.match?.activity.id ?? null]));
    expect(states).toEqual([
      ["Easy", "done", 1],
      ["Intervals", "missed", null],
      ["Long", "upcoming", null],
    ]);
    expect(week.days[5].unplanned.map((a) => [a.id, a.seconds])).toEqual([[2, 5400]]);
    expect(week.summary.keySessions).toEqual({ done: 0, total: 2 });
    expect(week.days[1].workouts[0].estLoad).toBeGreaterThan(0);
  });

  it("expands a spec into steps and a duration", () => {
    const db = createDb(":memory:");
    const resolved = resolveWorkout({ sport: "running" as const, kind: "intervals", spec: { sport: "running" as const, kind: "intervals", min: 50, work: { reps: 4, min: 4, zone: "Z4" as const, recMin: 2 } } }, null, db);
    expect(resolved.durationS).toBe(3000);
    expect(resolved.steps?.map((s) => s.kind)).toEqual(["warmup", "repeat", "cooldown"]);
  });
});
