import { describe, expect, it } from "vitest";
import type { RunRow } from "../contract/analysis";
import { addDays } from "../dates";
import type { LoadDay } from "../metrics/load";
import { intensityByWeek, longRunsByWeek, rampByWeek, weekStarts } from "./standards";

let nextId = 1;
function run(startLocal: string, km: number, zoneS: number[] | null = null): RunRow {
  return { id: nextId++, startLocal, distanceM: km * 1000, zoneS } as RunRow;
}

const day = (date: string, ctl: number): LoadDay => ({ date, load: 0, ctl, atl: 0, tsb: 0 });

describe("weekStarts", () => {
  it("lists the Mondays from the week of `from` through `to`", () => {
    expect(weekStarts("2026-01-07", "2026-01-19")).toEqual(["2026-01-05", "2026-01-12", "2026-01-19"]);
    expect(weekStarts("2026-01-05", "2026-01-11")).toEqual(["2026-01-05"]);
  });
});

describe("longRunsByWeek", () => {
  it("gives the week's km, its longest run and the longest run's share", () => {
    const r = longRunsByWeek(
      [run("2026-01-06 08:00:00", 10), run("2026-01-09 08:00:00", 5)],
      "2026-01-05",
      "2026-01-18",
    );
    expect(r.weeks).toEqual(["2026-01-05", "2026-01-12"]);
    expect(r.km).toEqual([15, 0]);
    expect(r.longestKm).toEqual([10, 0]);
    expect(r.share[0]).toBeCloseTo(0.667, 3);
    expect(r.share[1]).toBeNull();
  });

  it("gives zeros over an empty range", () => {
    const r = longRunsByWeek([], "2026-01-05", "2026-01-18");
    expect(r.km).toEqual([0, 0]);
    expect(r.longestKm).toEqual([0, 0]);
    expect(r.share).toEqual([null, null]);
  });
});

describe("intensityByWeek", () => {
  it("sums the zone seconds of a week and splits them low, moderate and high", () => {
    const r = intensityByWeek(
      [run("2026-01-06 08:00:00", 5, [600, 600, 0, 0, 0]), run("2026-01-08 08:00:00", 5, [0, 0, 300, 300, 200])],
      "2026-01-05",
      "2026-01-18",
    );
    expect(r.low[0]).toBeCloseTo(0.6);
    expect(r.moderate[0]).toBeCloseTo(0.15);
    expect(r.high[0]).toBeCloseTo(0.25);
  });

  it("gives 0/0/0 for a week without zone data", () => {
    const r = intensityByWeek([run("2026-01-06 08:00:00", 5)], "2026-01-05", "2026-01-18");
    expect([r.low[0], r.moderate[0], r.high[0]]).toEqual([0, 0, 0]);
    expect([r.low[1], r.moderate[1], r.high[1]]).toEqual([0, 0, 0]);
  });
});

describe("rampByWeek", () => {
  const days = (from: string, n: number, ctl: (i: number) => number) =>
    Array.from({ length: n }, (_, i) => day(addDays(from, i), ctl(i)));

  it("is CTL on the week's Sunday minus CTL on the Sunday before", () => {
    const flat = rampByWeek(
      days("2026-01-01", 30, () => 40),
      "2026-01-12",
      "2026-01-26",
    );
    expect(flat.weeks).toEqual(["2026-01-12", "2026-01-19", "2026-01-26"]);
    expect(flat.ramp).toEqual([0, 0, 0]);
    const rising = rampByWeek(
      days("2026-01-01", 30, (i) => i),
      "2026-01-12",
      "2026-01-25",
    );
    expect(rising.ramp).toEqual([7, 7]);
  });

  it("peaks on the week the load fell in", () => {
    // CTL jumps on Wednesday 2026-01-14, inside the week of Monday 2026-01-12.
    const series = days("2026-01-01", 30, (i) => (addDays("2026-01-01", i) >= "2026-01-14" ? 20 : 10));
    expect(rampByWeek(series, "2026-01-05", "2026-01-25").ramp).toEqual([0, 10, 0]);
  });

  it("ends the last week at `to`", () => {
    // Week of 2026-01-26 is cut at Wednesday 2026-01-28: CTL 27 minus CTL on 2026-01-25 (24).
    expect(
      rampByWeek(
        days("2026-01-01", 30, (i) => i),
        "2026-01-26",
        "2026-01-28",
      ).ramp,
    ).toEqual([3]);
  });

  it("is null when a day is missing", () => {
    // The series starts on Thursday 2026-01-01, so the week of Monday 2025-12-29 has no day before it.
    expect(
      rampByWeek(
        days("2026-01-01", 30, () => 40),
        "2025-12-29",
        "2026-01-12",
      ).ramp,
    ).toEqual([null, 0, 0]);
  });
});
