import { describe, expect, it } from "vitest";
import { PERCENTILES, type RawRun } from "../contract/analysis";
import { distributionData, runStats } from "./distribution";
import { withDerived } from "./runs";

const run = (id: number, startLocal: string, o: Partial<RawRun>) =>
  ({ id, name: `Run ${id}`, startLocal, ...o }) as RawRun;

describe("distributionData", () => {
  it("bins distances in 2 km bins", () => {
    const rows = withDerived([
      run(1, "2026-01-01 08:00:00", { distanceM: 5000 }),
      run(2, "2026-01-02 08:00:00", { distanceM: 5500 }),
      run(3, "2026-01-03 08:00:00", { distanceM: 10000 }),
    ]);
    expect(distributionData(rows).distanceKm).toEqual([
      { from: 4, to: 6, count: 2 },
      { from: 6, to: 8, count: 0 },
      { from: 8, to: 10, count: 0 },
      { from: 10, to: 12, count: 1 },
    ]);
  });

  it("bins by the given width", () => {
    const rows = withDerived([
      run(1, "2026-01-01 08:00:00", { distanceM: 3600 }),
      run(2, "2026-01-02 08:00:00", { distanceM: 4200 }),
      run(3, "2026-01-03 08:00:00", { distanceM: 9900 }),
    ]);
    expect(distributionData(rows, 5).distanceKm).toEqual([
      { from: 0, to: 5, count: 2 },
      { from: 5, to: 10, count: 1 },
    ]);
  });

  it("has one percentile per level, in SI units", () => {
    const rows = withDerived([
      run(1, "2026-01-01 08:00:00", { distanceM: 5000, avgSpeedMps: 1000 / 300 }),
      run(2, "2026-01-02 08:00:00", { distanceM: 10000, avgSpeedMps: 1000 / 360 }),
    ]);
    const d = distributionData(rows);
    expect(d.pacePercentiles.map((e) => e.p)).toEqual(PERCENTILES);
    expect(d.pacePercentiles.find((e) => e.p === 0.5)?.value).toBeCloseTo(330);
    expect(d.distancePercentiles.find((e) => e.p === 0.5)?.value).toBe(7500);
  });

  it("gives the days between runs with an expanding mean and a fit", () => {
    const rows = withDerived([
      run(1, "2026-01-01 08:00:00", {}),
      run(2, "2026-01-04 08:00:00", {}),
      run(3, "2026-01-05 08:00:00", {}),
    ]);
    const { rest } = distributionData(rows);
    expect(rest.dates).toEqual(["2026-01-04", "2026-01-05"]);
    expect(rest.days).toEqual([3, 1]);
    expect(rest.mean).toEqual([3, 2]);
    expect(rest.fit?.slope).toBeCloseTo(-2);
  });

  it("returns empty and null for no runs", () => {
    const d = distributionData([]);
    expect(d.distanceKm).toEqual([]);
    expect(d.pacePercentiles).toEqual(PERCENTILES.map((p) => ({ p, value: null })));
    expect(d.distancePercentiles.every((e) => e.value === null)).toBe(true);
    expect(d.rest).toEqual({ dates: [], days: [], mean: [], fit: null });
  });
});

describe("runStats", () => {
  it("sums only the totals and uses the sample stdev", () => {
    const rows = withDerived([
      run(1, "2026-01-01 08:00:00", { distanceM: 5000, movingS: 1500, avgHr: 150, steps: 100 }),
      run(2, "2026-01-02 08:00:00", { distanceM: 10000, movingS: 3300, avgHr: 160, steps: null }),
    ]);
    const by = Object.fromEntries(runStats(rows).map((s) => [s.field, s]));
    expect(by.distanceM).toEqual({
      field: "distanceM",
      sum: 15000,
      mean: 7500,
      stdev: expect.closeTo(3535.534, 2),
      min: 5000,
      max: 10000,
    });
    expect(by.movingS.sum).toBe(4800);
    expect(by.steps).toMatchObject({ sum: 100, mean: 100, stdev: null });
    expect(by.avgHr).toMatchObject({ sum: null, mean: 155 });
    expect(by.avgHr.stdev).toBeCloseTo(7.0711, 3);
  });

  it("takes the mean pace from total distance over total moving time", () => {
    const rows = withDerived([
      run(1, "2026-01-01 08:00:00", { distanceM: 1000, movingS: 300, avgSpeedMps: 1000 / 300 }),
      run(2, "2026-01-02 08:00:00", { distanceM: 9000, movingS: 3600, avgSpeedMps: 9000 / 3600 }),
    ]);
    const pace = runStats(rows).find((s) => s.field === "paceS");
    expect(pace?.mean).toBeCloseTo(3900 / 10);
  });

  it("gives the fastest and slowest pace as min and max, while the mean stays distance over time", () => {
    const rows = withDerived([
      run(1, "2026-01-01 08:00:00", { distanceM: 1000, movingS: 300, avgSpeedMps: 1000 / 300 }),
      run(2, "2026-01-02 08:00:00", { distanceM: 9000, movingS: 3600, avgSpeedMps: 9000 / 3600 }),
    ]);
    const pace = runStats(rows).find((s) => s.field === "paceS");
    expect(pace?.min).toBeCloseTo(300);
    expect(pace?.max).toBeCloseTo(400);
    expect(pace?.mean).toBeCloseTo(390);
  });

  it("lists the fields in the owner's sheet order", () => {
    const fields = runStats([]).map((s) => s.field);
    expect(fields.slice(0, 3)).toEqual(["distanceM", "movingS", "avgHr"]);
    expect(fields.at(-1)).toBe("trainingLoad");
    expect(fields).not.toContain("day");
  });

  it("is all null for no runs", () => {
    const stats = runStats([]);
    expect(stats.length).toBeGreaterThan(0);
    expect(
      stats.every((s) => s.sum === null && s.mean === null && s.stdev === null && s.min === null && s.max === null),
    ).toBe(true);
  });
});
