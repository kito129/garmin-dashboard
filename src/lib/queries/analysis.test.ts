import { describe, expect, it } from "vitest";
import { createDb } from "../db";
import { activities } from "../db/schema";
import { planProgress, runAnalysis, runRows, scatterAnalysis, selectRuns } from "./analysis";
import { createPlan } from "./plans";
import { setSetting } from "./settings";

type Seed = {
  id: number;
  typeKey: string;
  sport: string;
  startLocal: string;
  distanceM?: number;
  trainingLoad?: number;
  raw?: Record<string, unknown>;
};

function seed(rows: Seed[]) {
  const db = createDb(":memory:");
  for (const r of rows) {
    db.insert(activities)
      .values({
        id: r.id,
        typeKey: r.typeKey,
        sport: r.sport,
        startLocal: r.startLocal,
        startUtc: Date.parse(r.startLocal.replace(" ", "T") + "Z"),
        distanceM: r.distanceM ?? 10000,
        movingS: 3000,
        trainingLoad: r.trainingLoad ?? null,
        raw: (r.raw ?? {}) as never,
        syncedAt: 0,
      })
      .run();
  }
  return db;
}

describe("runRows", () => {
  const db = seed([
    {
      id: 3,
      typeKey: "trail_running",
      sport: "running",
      startLocal: "2026-03-05 08:00:00",
      raw: {
        trainingEffectLabel: "TEMPO",
        avgStrideLength: 112,
        differenceBodyBattery: -9,
        hrTimeInZone_1: 60,
        hrTimeInZone_3: 120,
      },
    },
    { id: 2, typeKey: "cycling", sport: "cycling", startLocal: "2026-03-03 08:00:00" },
    { id: 1, typeKey: "running", sport: "running", startLocal: "2026-03-01 08:00:00" },
  ]);

  it("returns the runs oldest first and not the ride", () => {
    expect(runRows(db).map((r) => r.id)).toEqual([1, 3]);
  });

  it("reads raw fields: stride in metres, body battery, zones", () => {
    const [road, trail] = runRows(db);
    expect(trail.strideM).toBeCloseTo(1.12);
    expect(trail.bodyBatteryDelta).toBe(-9);
    expect(trail.zoneS).toEqual([60, 0, 120, 0, 0]);
    expect(trail.teLabel).toBe("TEMPO");
    expect(road.teLabel).toBeNull();
    expect(road.strideM).toBeNull();
    expect(road.zoneS).toBeNull();
    expect(road.distanceM).toBe(10000);
  });
});

describe("runAnalysis", () => {
  it("starts at the earliest run without `from`, reads the yearly goal and scopes the count to the filter", () => {
    const db = seed([
      { id: 3, typeKey: "trail_running", sport: "running", startLocal: "2026-03-05 08:00:00" },
      { id: 1, typeKey: "running", sport: "running", startLocal: "2026-01-10 08:00:00" },
    ]);
    setSetting("training.yearlyKm", { km: 100 }, db);
    const all = runAnalysis({ to: "2026-03-31", run: "all", excludeShort: false, binKm: 2 }, db);
    expect(all.from).toBe("2026-01-10");
    expect(all.count).toBe(2);
    expect(all.volume.months.months).toEqual(["2026-01-01", "2026-02-01", "2026-03-01"]);
    expect(all.volume.goal?.km).toBe(20);
    const trail = runAnalysis(
      { from: "2026-02-01", to: "2026-03-31", run: "trail", excludeShort: false, binKm: 2 },
      db,
    );
    expect(trail.from).toBe("2026-02-01");
    expect(trail.count).toBe(1);
    expect(trail.volume.goal?.km).toBe(20);
  });

  it("has no goal until the setting exists", () => {
    const db = seed([]);
    expect(runAnalysis({ to: "2026-03-31", run: "all", excludeShort: false, binKm: 2 }, db).volume.goal).toBeNull();
  });
});

describe("runAnalysis distribution and stats", () => {
  const db = seed([
    { id: 1, typeKey: "running", sport: "running", startLocal: "2026-01-01 08:00:00" },
    { id: 2, typeKey: "trail_running", sport: "running", startLocal: "2026-01-02 08:00:00" },
    { id: 3, typeKey: "running", sport: "running", startLocal: "2026-01-05 08:00:00" },
  ]);

  it("keeps the gap to the previous run of the type across the range cut", () => {
    const result = runAnalysis(
      { from: "2026-01-02", to: "2026-01-31", run: "road", excludeShort: false, binKm: 2 },
      db,
    );
    expect(result.distribution.rest.days).toEqual([4]);
    expect(result.stats.find((s) => s.field === "distanceM")?.sum).toBe(10000);
  });

  it("returns empty distribution and null stats for no runs", () => {
    const result = runAnalysis({ from: "2026-02-01", to: "2026-02-28", run: "all", excludeShort: false, binKm: 2 }, db);
    expect(result.distribution.distanceKm).toEqual([]);
    expect(result.stats.every((s) => s.mean === null)).toBe(true);
  });
});

describe("runAnalysis standards", () => {
  const db = seed([
    { id: 1, typeKey: "running", sport: "running", startLocal: "2026-01-06 08:00:00", trainingLoad: 100 },
    { id: 2, typeKey: "cycling", sport: "cycling", startLocal: "2026-01-14 08:00:00", trainingLoad: 100 },
    {
      id: 3,
      typeKey: "running",
      sport: "running",
      startLocal: "2026-01-21 08:00:00",
      distanceM: 1000,
      trainingLoad: 50,
    },
  ]);
  const params = { from: "2026-01-05", to: "2026-01-25", excludeShort: false, binKm: 2 } as const;

  it("gives every series one entry per week", () => {
    const { standards } = runAnalysis({ ...params, run: "all" }, db);
    expect(standards.weeks).toEqual(["2026-01-05", "2026-01-12", "2026-01-19"]);
    for (const [key, series] of Object.entries(standards)) expect([key, series.length]).toEqual([key, 3]);
    expect(standards.km).toEqual([10, 0, 1]);
  });

  it("filters the run series but not the ramp", () => {
    const all = runAnalysis({ ...params, run: "all" }, db).standards;
    const trail = runAnalysis({ ...params, run: "trail" }, db).standards;
    expect(trail.km).toEqual([0, 0, 0]);
    expect(trail.ramp).toEqual(all.ramp);
    expect(all.ramp[0]).toBeNull();
    expect(all.ramp[2]).not.toBeNull();
    const short = runAnalysis({ ...params, run: "all", excludeShort: true }, db).standards;
    expect(short.km).toEqual([10, 0, 0]);
    expect(short.ramp).toEqual(all.ramp);
  });
});

describe("runAnalysis with short runs", () => {
  const db = seed([
    { id: 1, typeKey: "running", sport: "running", startLocal: "2026-03-01 08:00:00", distanceM: 1000 },
    { id: 2, typeKey: "running", sport: "running", startLocal: "2026-03-02 08:00:00", distanceM: 10000 },
  ]);

  it("leaves runs under 2 km out of the count, the goal and the years when excludeShort is set", () => {
    setSetting("training.yearlyKm", { km: 100 }, db);
    const result = runAnalysis({ to: "2026-03-31", run: "all", excludeShort: true, binKm: 2 }, db);
    expect(result.count).toBe(1);
    expect(result.volume.goal?.km).toBe(10);
    expect(result.volume.years[0].count).toBe(1);
  });

  it("counts them when excludeShort is off", () => {
    const result = runAnalysis({ to: "2026-03-31", run: "all", excludeShort: false, binKm: 2 }, db);
    expect(result.count).toBe(2);
  });
});

describe("scatterAnalysis", () => {
  const db = seed([
    { id: 1, typeKey: "running", sport: "running", startLocal: "2026-01-01 08:00:00" },
    { id: 2, typeKey: "trail_running", sport: "running", startLocal: "2026-01-04 08:00:00" },
    { id: 3, typeKey: "running", sport: "running", startLocal: "2026-01-08 08:00:00", distanceM: 1000 },
  ]);

  it("keeps the gap to the run before the range and applies the filters", () => {
    const base = { from: "2026-01-02", to: "2026-01-31", run: "all", excludeShort: true, binKm: 2 } as const;
    const data = scatterAnalysis({ ...base, x: "distanceM", ys: ["restDays"] }, db);
    expect(data.series[0].points).toEqual([[10000, 3, 2]]);
    const withShort = scatterAnalysis({ ...base, excludeShort: false, x: "distanceM", ys: ["restDays"] }, db);
    expect(withShort.series[0].points.map((p) => p[2])).toEqual([2, 3]);
    const road = scatterAnalysis({ ...base, run: "road", x: "distanceM", ys: ["restDays"] }, db);
    expect(road.series[0].points).toEqual([]);
  });

  it("keeps only the easy runs when asked, as the Progress tiles do", () => {
    const labelled = seed([
      {
        id: 1,
        typeKey: "running",
        sport: "running",
        startLocal: "2026-01-01 08:00:00",
        raw: { trainingEffectLabel: "AEROBIC_BASE" },
      },
      {
        id: 2,
        typeKey: "running",
        sport: "running",
        startLocal: "2026-01-03 08:00:00",
        raw: { trainingEffectLabel: "TEMPO" },
      },
      {
        id: 3,
        typeKey: "running",
        sport: "running",
        startLocal: "2026-01-05 08:00:00",
        raw: { trainingEffectLabel: "RECOVERY" },
      },
      { id: 4, typeKey: "running", sport: "running", startLocal: "2026-01-07 08:00:00" },
    ]);
    const base = {
      from: "2026-01-01",
      to: "2026-01-31",
      run: "all",
      excludeShort: true,
      x: "day",
      ys: ["distanceM"],
    } as const;
    const ids = (easyOnly?: boolean) =>
      scatterAnalysis({ ...base, ys: [...base.ys], easyOnly }, labelled).series[0].points.map((p) => p[2]);
    expect(ids(true)).toEqual([1, 3]);
    expect(ids()).toEqual([1, 2, 3, 4]);
  });
});

describe("selectRuns", () => {
  const db = seed([
    { id: 1, typeKey: "running", sport: "running", startLocal: "2026-01-01 08:00:00", distanceM: 1000 },
    { id: 2, typeKey: "running", sport: "running", startLocal: "2026-02-10 08:00:00", distanceM: 10000 },
  ]);
  const params = { to: "2026-03-31", run: "all", excludeShort: true, binKm: 2 } as const;

  it("starts the range at the earliest run that is left after the short ones go", () => {
    const { from, shortDropped, typed } = selectRuns(params, db);
    expect(from).toBe("2026-02-10");
    expect(shortDropped.map((r) => r.id)).toEqual([2]);
    expect(typed.map((r) => r.id)).toEqual([2]);
  });

  it("gives runAnalysis and scatterAnalysis the same `from`", () => {
    expect(runAnalysis(params, db).from).toBe("2026-02-10");
    expect(
      scatterAnalysis({ ...params, x: "distanceM", ys: ["movingS"] }, db).series[0].points.map((p) => p[2]),
    ).toEqual([2]);
  });
});

describe("planProgress", () => {
  const input = { name: "P", goalId: null, startDate: "2026-03-01", endDate: "2026-06-01" };

  it("is null for an unknown plan", () => {
    expect(planProgress(99, "2026-03-10", true, createDb(":memory:"))).toBeNull();
  });

  it("compares the runs before the start with the latest ones, over all run types", () => {
    const db = seed([
      { id: 1, typeKey: "running", sport: "running", startLocal: "2026-02-10 08:00:00", distanceM: 20000 },
      { id: 2, typeKey: "trail_running", sport: "running", startLocal: "2026-03-05 08:00:00", distanceM: 40000 },
      { id: 3, typeKey: "running", sport: "running", startLocal: "2026-03-06 08:00:00", distanceM: 1000 },
    ]);
    const plan = createPlan(input, db);
    const p = planProgress(plan.id, "2026-03-28", true, db)!;
    expect(p.from).toBe("2026-02-01");
    expect(p.to).toBe("2026-03-28");
    expect(p.started).toBe(true);
    expect(p.startWindow).toMatchObject({ from: "2026-02-01", to: "2026-02-28", days: 28, runs: 1 });
    expect(p.nowWindow).toMatchObject({ from: "2026-03-01", to: "2026-03-28", days: 28, runs: 1 });
    expect(p.kpis.find((k) => k.key === "kmPerWeek")).toMatchObject({ start: 5, now: 10 });
    expect(planProgress(plan.id, "2026-03-28", false, db)!.kpis[0].now).toBeCloseTo(10.25);
  });

  it("keeps the start window and nulls every now before the plan starts", () => {
    const db = seed([
      { id: 1, typeKey: "running", sport: "running", startLocal: "2026-02-10 08:00:00", distanceM: 20000 },
    ]);
    const plan = createPlan(input, db);
    const p = planProgress(plan.id, "2026-02-20", true, db)!;
    expect(p.to).toBe("2026-02-20");
    // The start window stops at today: 20 km over 20 days.
    expect(p.kpis[0].start).toBeCloseTo(7);
    expect(p.kpis.every((k) => k.now === null)).toBe(true);
    expect(p.started).toBe(false);
  });
});
