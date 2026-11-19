import { describe, expect, it } from "vitest";
import { createDb } from "../db";
import type { ActivitySummary } from "../garmin/types";
import { toActivityRow, upsertActivities } from "../sync/activities";
import { planningOverview, planSummary, planWeek, resolveWorkout } from "./planning";
import { activatePlan, createPlan, createWorkout, updatePlan } from "./plans";

const activity = (
  id: number,
  date: string,
  typeKey: string,
  minutes: number,
  extra: Partial<ActivitySummary> = {},
): ActivitySummary => ({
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
    upsertActivities(
      db,
      [activity(1, "2026-10-27", "running", 50), activity(2, "2026-10-31", "paddelball", 90, { distance: 900 })].map(
        (a) => toActivityRow(a, 0)!,
      ),
    );
    const plan = createPlan({ name: "Base", startDate: "2026-10-26", endDate: "2026-12-20" }, db);
    const base = { sport: "running" as const, intensity: "low" as const, fixed: false, status: "planned" as const };
    createWorkout(plan.id, { ...base, date: "2026-10-27", kind: "easy", title: "Easy", durationS: 2700 }, db);
    createWorkout(
      plan.id,
      { ...base, date: "2026-10-29", kind: "intervals", title: "Intervals", durationS: 3300, intensity: "high" },
      db,
    );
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
    const resolved = resolveWorkout(
      {
        sport: "running" as const,
        kind: "intervals",
        spec: {
          sport: "running" as const,
          kind: "intervals",
          min: 50,
          work: { reps: 4, min: 4, zone: "Z4" as const, recMin: 2 },
        },
      },
      null,
      db,
    );
    expect(resolved.durationS).toBe(3000);
    expect(resolved.steps?.map((s) => s.kind)).toEqual(["warmup", "repeat", "cooldown"]);
  });
});

describe("planSummary", () => {
  const seed = () => {
    const db = createDb(":memory:");
    upsertActivities(
      db,
      [
        activity(1, "2026-10-27", "running", 50),
        activity(2, "2026-10-31", "paddelball", 90, { distance: 900 }),
        activity(3, "2026-11-02", "running", 55),
        activity(4, "2026-11-06", "cycling", 70),
      ].map((a) => toActivityRow(a, 0)!),
    );
    const plan = createPlan({ name: "Base", startDate: "2026-10-26", endDate: "2026-11-15" }, db);
    const base = { sport: "running" as const, intensity: "low" as const, fixed: false, status: "planned" as const };
    createWorkout(plan.id, { ...base, date: "2026-10-27", kind: "easy", title: "Easy", durationS: 2700 }, db);
    createWorkout(
      plan.id,
      { ...base, date: "2026-10-29", kind: "intervals", title: "Intervals", durationS: 3300, intensity: "high" },
      db,
    );
    createWorkout(plan.id, { ...base, date: "2026-11-01", kind: "long", title: "Long", durationS: 5400 }, db);
    createWorkout(plan.id, { ...base, date: "2026-11-02", kind: "easy", title: "Easy 2", durationS: 3000 }, db);
    createWorkout(
      plan.id,
      { ...base, date: "2026-11-05", kind: "intervals", title: "Intervals 2", durationS: 3600, intensity: "high" },
      db,
    );
    createWorkout(
      plan.id,
      { ...base, date: "2026-11-07", kind: "easy", title: "Skipped", durationS: 1800, status: "skipped" },
      db,
    );
    createWorkout(
      plan.id,
      { ...base, sport: "cycling", date: "2026-11-06", kind: "cross", title: "Ride", durationS: 4200 },
      db,
    );
    return { db, plan };
  };

  it("gives every week the numbers the Week tab shows for it", () => {
    const { db, plan } = seed();
    const today = "2026-11-03";
    const summary = planSummary(plan.id, today, db)!;
    expect(summary.weeks.map((w) => w.weekStart)).toEqual(["2026-10-26", "2026-11-02", "2026-11-09"]);

    for (const row of summary.weeks) {
      const week = planWeek(plan.id, row.weekStart, today, db).summary;
      expect(row.plannedS).toBe(week.plannedS);
      expect(row.doneS).toBe(week.doneS);
      expect(row.plannedLoad).toBe(week.plannedLoad);
      expect(row.actualLoad).toBe(week.actualLoad);
    }
    expect(summary.weeks[0].plannedS).toBeGreaterThan(0);
    expect(summary.weeks[0].doneS).toBeGreaterThan(0);
  });

  it("adds the weeks up to the plan totals", () => {
    const { db, plan } = seed();
    const { weeks, totals } = planSummary(plan.id, "2026-11-03", db)!;
    expect(totals.plannedS).toBe(weeks.reduce((sum, w) => sum + w.plannedS, 0));
    expect(totals.sessions).toBe(6); // the skipped workout is not one
    expect(totals.longPeak).toEqual({ seconds: 5400, date: "2026-11-01", sport: "running" });
    expect(totals.toDate.volume).not.toBeNull();
  });

  it("has no phases for a plan without a skeleton", () => {
    const { db, plan } = seed();
    expect(planSummary(plan.id, "2026-11-03", db)!.weeks.every((w) => w.phase === null)).toBe(true);
  });

  it("is null for a plan that does not exist", () => {
    expect(planSummary(999, "2026-11-03", createDb(":memory:"))).toBeNull();
  });
});

describe("planningOverview generating", () => {
  const now = Date.parse("2026-11-08T12:00:00Z");
  const running = (heartbeat: number) => ({
    status: "running",
    done: 1,
    total: 4,
    model: "m",
    startedAt: heartbeat,
    heartbeat,
    fallbacks: 0,
  });
  const setup = (generation: unknown) => {
    const db = createDb(":memory:");
    const plan = createPlan({ name: "Base", startDate: "2026-10-26", endDate: "2026-12-20" }, db);
    updatePlan(plan.id, { generation }, db);
    return db;
  };

  it("generating is true while the heartbeat is fresh", () => {
    const db = setup(running(now - 60_000));
    expect(planningOverview(db, now).plans[0].generating).toBe(true);
  });

  it("generating is false once the heartbeat is older than 3 minutes", () => {
    const db = setup(running(now - 3 * 60_000 - 1));
    const overview = planningOverview(db, now);
    expect(overview.plans[0].generating).toBe(false);
    expect(overview.plans[0].generation).toMatchObject({ status: "running" });
  });

  it("generating is false for a plan without a job or a finished one", () => {
    expect(planningOverview(setup(null), now).plans[0].generating).toBe(false);
    expect(planningOverview(setup({ ...running(now), status: "done" }), now).plans[0].generating).toBe(false);
  });

  it("the active plan carries the flag too", () => {
    const db = setup(running(now));
    const plan = planningOverview(db, now).plans[0];
    activatePlan(plan.id, db);
    expect(planningOverview(db, now).active?.generating).toBe(true);
  });
});
