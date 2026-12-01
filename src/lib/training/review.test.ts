import { describe, expect, it } from "vitest";
import { createDb } from "../db";
import type { ActivitySummary } from "../garmin/types";
import type { HealthDay } from "../contract/health";
import type { PlanWeek } from "../contract/plans";
import { planWeek } from "../queries/planning";
import { createPlan, createWorkout } from "../queries/plans";
import { toActivityRow, upsertActivities } from "../sync/activities";
import { readinessFlags, weekForReview } from "./review";

const day = (date: string, extra: Partial<HealthDay>) =>
  ({ date, restingHr: null, hrvStatus: null, ...extra }) as HealthDay;
const week = (states: string[]) =>
  ({
    days: [
      {
        date: "2026-10-19",
        workouts: states.map((state, i) => ({ title: `W${i}`, kind: "intervals", intensity: "high", state })),
        unplanned: [],
      },
    ],
  }) as unknown as PlanWeek;

describe("readinessFlags", () => {
  it("flags missed key sessions, low HRV, heavy fatigue and a raised resting heart rate", () => {
    const health = [
      ...Array.from({ length: 10 }, (_, i) => day(`2026-10-${String(10 + i).padStart(2, "0")}`, { restingHr: 50 })),
      day("2026-10-20", { restingHr: 57, hrvStatus: "LOW" }),
      day("2026-10-21", { restingHr: 58, hrvStatus: "UNBALANCED" }),
      day("2026-10-22", { restingHr: 57, hrvStatus: "LOW" }),
    ];
    expect(readinessFlags(week(["missed", "done"]), health, -35).map((f) => f.code)).toEqual([
      "missed-key",
      "hrv-low",
      "tsb-low",
      "resting-hr-up",
    ]);
  });

  it("stays quiet when all is well", () => {
    expect(readinessFlags(week(["done"]), [day("2026-10-20", { restingHr: 50, hrvStatus: "BALANCED" })], 5)).toEqual(
      [],
    );
  });
});

describe("weekForReview", () => {
  const activity = (
    id: number,
    date: string,
    typeKey: string,
    minutes: number,
    load: number,
    extra: Partial<ActivitySummary> = {},
  ): ActivitySummary => ({
    activityId: id,
    activityName: `${typeKey} ${id}`,
    activityType: { typeKey },
    startTimeLocal: `${date} 10:00:00`,
    startTimeGMT: `${date} 08:00:00`,
    beginTimestamp: Date.parse(`${date}T08:00:00Z`),
    duration: minutes * 60,
    movingDuration: minutes * 60,
    distance: 10_000,
    activityTrainingLoad: load,
    trainingEffectLabel: "AEROBIC_BASE",
    ...extra,
  });

  // The week of 26 Oct 2026: a mountain hike stands in for the long run, the swim is missed, padel
  // is an extra, and a run on the 28th was linked by hand to a workout of the next week.
  const seed = () => {
    const db = createDb(":memory:");
    upsertActivities(
      db,
      [
        activity(1, "2026-10-31", "hiking", 443, 106, { elevationGain: 1437 }),
        activity(2, "2026-10-31", "paddelball", 86, 26),
        activity(3, "2026-10-28", "running", 40, 60),
      ].map((a) => toActivityRow(a, 0)!),
    );
    const plan = createPlan({ name: "Base", startDate: "2026-10-26", endDate: "2026-11-15" }, db);
    const base = { intensity: "low" as const, fixed: false, status: "planned" as const };
    const long = createWorkout(
      plan.id,
      { ...base, sport: "running", date: "2026-11-01", kind: "long", title: "Long run", durationS: 2100 },
      db,
    );
    createWorkout(
      plan.id,
      { ...base, sport: "swimming", date: "2026-10-29", kind: "easy", title: "Easy swim", durationS: 1800 },
      db,
    );
    createWorkout(
      plan.id,
      {
        ...base,
        sport: "running",
        date: "2026-11-03",
        kind: "easy",
        title: "Easy run",
        durationS: 2400,
        activityId: 3,
      },
      db,
    );
    return { db, plan, long };
  };

  it("tells the model what stood in, what was missed and what belongs to another week", () => {
    const { db, plan, long } = seed();
    const review = weekForReview(planWeek(plan.id, "2026-10-26", "2026-11-04", db));

    const sessions = new Map(review.sessions.map((x) => [x.title, x]));
    expect(sessions.get("Long run")).toMatchObject({
      id: long.id,
      sport: "running",
      state: expect.stringMatching(/done|longer/),
      plannedMin: 35,
    });
    expect(sessions.get("Long run")!.standIn).toMatch(/^hiking 1 for a planned running long/);
    expect(sessions.get("Long run")!.executionPct).toBeGreaterThan(50);
    expect(sessions.get("Easy swim")).toMatchObject({ state: "missed", executionPct: undefined, standIn: undefined });

    // Padel is an extra and adds its load; the run linked to next week's workout does not.
    expect(review.unplanned.find((u) => u.sport === "racket")).toMatchObject({
      load: 26,
      countsTowardWeekOf: undefined,
    });
    expect(review.unplanned.find((u) => u.sport === "running")).toMatchObject({
      load: undefined,
      countsTowardWeekOf: "2026-11-02",
    });
    expect(review.trainingLoad).toEqual({ planned: expect.any(Number), actual: 106 + 26, extraFromUnplanned: 26 });
    expect(review.adherencePct).toBe(50); // the long run stood in for; the swim was missed
    expect(Object.keys(review.actualIntensityMin)).toEqual(["low", "moderate", "high"]);
  });
});
