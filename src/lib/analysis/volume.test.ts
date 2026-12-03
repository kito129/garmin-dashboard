import { describe, expect, it } from "vitest";
import type { RawRun } from "../contract/analysis";
import { monthCurves, volumeData } from "./volume";

let nextId = 1;
function run(startLocal: string, km: number, typeKey = "running"): RawRun {
  return {
    id: nextId++,
    name: null,
    startLocal,
    sport: "running",
    typeKey,
    distanceM: km * 1000,
    movingS: 3000,
    durationS: 3000,
    trainingLoad: null,
    elevGainM: null,
  } as RawRun;
}

const p = { run: "all", from: "2026-01-01", to: "2026-02-28", goalKm: null } as const;

describe("volumeData", () => {
  it("sums km per month with a trailing mean and zero months", () => {
    const { months } = volumeData([run("2026-01-05 08:00:00", 5), run("2026-01-20 08:00:00", 10)], p);
    expect(months.months).toEqual(["2026-01-01", "2026-02-01"]);
    expect(months.km).toEqual([15, 0]);
    expect(months.kmTrend).toEqual([15, 7.5]);
    expect(months.count).toEqual([2, 0]);
  });

  it("takes the month trends over the history before `from`, leaving the bars in range", () => {
    const q = { ...p, from: "2026-02-01", to: "2026-03-31" };
    const { months } = volumeData([run("2026-01-10 08:00:00", 30), run("2026-02-10 08:00:00", 6)], q);
    expect(months.km).toEqual([6, 0]);
    expect(months.kmTrend).toEqual([18, 12]);
    expect(months.count).toEqual([1, 0]);
    expect(months.countTrend).toEqual([1, 2 / 3]);
  });

  it("takes the per-run trend over the runs before `from`", () => {
    const q = { ...p, from: "2026-02-01" };
    const { runs } = volumeData([run("2026-01-10 08:00:00", 30), run("2026-02-10 08:00:00", 6)], q);
    expect(runs.km).toEqual([6]);
    expect(runs.kmTrend).toEqual([18]);
    expect(runs.cumulativeKm).toEqual([6]);
  });

  it("gives per-run bars with a 10-run trend and a running total", () => {
    const { runs } = volumeData([run("2026-01-05 08:00:00", 5), run("2026-01-20 08:00:00", 10)], p);
    expect(runs.dates).toEqual(["2026-01-05", "2026-01-20"]);
    expect(runs.km).toEqual([5, 10]);
    expect(runs.kmTrend).toEqual([5, 7.5]);
    expect(runs.cumulativeKm).toEqual([5, 15]);
  });

  it("keeps the bounds inclusive: a run on `to` counts, one the day after does not", () => {
    const { runs } = volumeData(
      [run("2026-01-01 00:00:00", 1), run("2026-02-28 23:00:00", 2), run("2026-03-01 07:00:00", 4)],
      p,
    );
    expect(runs.km).toEqual([1, 2]);
  });

  it("counts years and the goal over all history whatever `from`", () => {
    const all = [run("2025-12-20 08:00:00", 100), run("2026-02-10 08:00:00", 20), run("2026-05-10 08:00:00", 30)];
    const v = volumeData(all, { ...p, from: "2026-04-01", to: "2026-07-02", goalKm: 800 });
    expect(v.years).toEqual([
      { year: 2025, km: 100, count: 1, avgKm: 100 },
      { year: 2026, km: 50, count: 2, avgKm: 25 },
    ]);
    expect(v.goal?.km).toBe(50);
    expect(v.months.km.reduce((a, b) => a + b, 0)).toBe(30);
  });

  it("reaches half the goal at the half of the year", () => {
    const v = volumeData([run("2026-03-01 08:00:00", 400)], {
      ...p,
      from: "2026-01-01",
      to: "2026-07-02",
      goalKm: 800,
    });
    expect(v.goal).toEqual({
      year: 2026,
      goalKm: 800,
      km: 400,
      share: 0.5,
      expectedShare: 183 / 365,
      projectedKm: 400 / (183 / 365),
    });
  });

  it("has no goal without a setting", () => {
    expect(volumeData([], p).goal).toBeNull();
  });

  it("filters by run type except in years and goal", () => {
    const all = [run("2026-01-05 08:00:00", 10), run("2026-01-06 08:00:00", 3, "trail_running")];
    const v = volumeData(all, { ...p, run: "trail", goalKm: 100 });
    expect(v.months.km).toEqual([3, 0]);
    expect(v.goal?.km).toBe(13);
    expect(v.years[0].km).toBe(13);
  });

  it("counts weekdays Monday first over the runs in range", () => {
    // 2026-01-05 is a Monday.
    expect(volumeData([run("2026-01-05 08:00:00", 5)], p).weekdays).toEqual([1, 0, 0, 0, 0, 0, 0]);
  });

  it("is empty without runs", () => {
    const v = volumeData([], { ...p, goalKm: 500 });
    expect(v.months.km).toEqual([0, 0]);
    expect(v.years).toEqual([]);
    expect(v.goal?.km).toBe(0);
    expect(v.runs.dates).toEqual([]);
  });

  it("marks the months the range covers in part", () => {
    const v = volumeData([], { ...p, from: "2026-01-15", to: "2026-02-10" });
    expect(v.months.partial).toEqual([true, true]);
  });
});

describe("monthCurves", () => {
  it("accumulates a run on the 3rd from day 3 and nulls days past the month", () => {
    const { curves } = monthCurves([run("2026-02-03 08:00:00", 5)], "2026-03-10");
    const feb = curves.find((c) => c.month === "2026-02-01")!;
    expect(feb.km).toHaveLength(31);
    expect(feb.km.slice(0, 4)).toEqual([0, 0, 5, 5]);
    expect(feb.km[27]).toBe(5);
    expect(feb.km.slice(28)).toEqual([null, null, null]);
  });

  it("covers 12 months ending at `to`, null past `to`, with a mean over curves that have a value", () => {
    const { curves, average } = monthCurves(
      [run("2026-02-03 08:00:00", 6), run("2026-03-02 08:00:00", 2)],
      "2026-03-10",
    );
    expect(curves.map((c) => c.month)[0]).toBe("2025-04-01");
    expect(curves).toHaveLength(12);
    const mar = curves[11];
    expect(mar.month).toBe("2026-03-01");
    expect(mar.km[9]).toBe(2);
    expect(mar.km[10]).toBeNull();
    // Day 15: every curve but March has a value; day 5: all 12 do.
    expect(average[4]).toBeCloseTo((6 + 2) / 12);
    expect(average[14]).toBeCloseTo(6 / 11);
    // Day 31 exists in six months, none of them with a run.
    expect(average[30]).toBe(0);
  });
});
