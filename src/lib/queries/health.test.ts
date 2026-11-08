import { describe, expect, it } from "vitest";
import { createDb } from "../db";
import { healthDays } from "../db/schema";
import { healthCoverage, healthRange } from "./health";

describe("healthRange", () => {
  it("returns every day in the range and flattens each kind of data", () => {
    const db = createDb(":memory:");
    db.insert(healthDays)
      .values([
        {
          kind: "summary",
          date: "2026-10-20",
          raw: {
            heartRate: { restingValue: 52 },
            movement: { steps: { value: 9000, goal: 8000 } },
            stress: { avgLevel: -1, restDurationInMillis: 3_600_000 },
          },
          syncedAt: 0,
        },
        {
          kind: "sleep",
          date: "2026-10-20",
          raw: {
            sleepTimeSeconds: 27000,
            deepSleepSeconds: 5400,
            sleepScores: { overall: { value: 72, qualifierKey: "FAIR" } },
          },
          syncedAt: 0,
        },
        {
          kind: "hrv",
          date: "2026-10-21",
          raw: { lastNightAvg: 61, baseline: { balancedLow: 52, balancedUpper: 70 } },
          syncedAt: 0,
        },
        { kind: "weight", date: "2026-10-21", raw: { latestWeight: { weight: 72500 } }, syncedAt: 0 },
      ])
      .run();

    const days = healthRange("2026-10-19", "2026-10-21", db);

    expect(days.map((d) => d.date)).toEqual(["2026-10-19", "2026-10-20", "2026-10-21"]);
    expect(days[0].restingHr).toBeNull();
    expect(days[1]).toMatchObject({
      restingHr: 52,
      steps: 9000,
      stepsGoal: 8000,
      stressAvg: null, // -1 means "not enough data"
      stressRestMin: 60,
      sleepSeconds: 27000,
      deepSeconds: 5400,
      sleepScore: 72,
      sleepQuality: "FAIR",
    });
    expect(days[2]).toMatchObject({ hrvLastNight: 61, hrvBalancedLow: 52, weightKg: 72.5 });
  });
});

describe("healthCoverage", () => {
  it("healthCoverage counts days per kind with the first and last date", () => {
    const db = createDb(":memory:");
    db.insert(healthDays)
      .values([
        { kind: "sleep", date: "2026-01-01", raw: {}, syncedAt: 0 },
        { kind: "sleep", date: "2026-01-03", raw: {}, syncedAt: 0 },
        { kind: "hrv", date: "2026-01-02", raw: {}, syncedAt: 0 },
      ])
      .run();
    const rows = healthCoverage(db).sort((a, b) => a.kind.localeCompare(b.kind));
    expect(rows).toEqual([
      { kind: "hrv", days: 1, from: "2026-01-02", to: "2026-01-02" },
      { kind: "sleep", days: 2, from: "2026-01-01", to: "2026-01-03" },
    ]);
  });
});
