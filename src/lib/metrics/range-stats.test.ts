import { describe, expect, it } from "vitest";
import type { Streams } from "../fit/parse";
import { rangeCells, rangeStats, type RangeStats } from "./range-stats";
import { metricsFor } from "./stream-metrics";
import { computeSplits } from "./splits";

const second = (n: number) => Array.from({ length: n }, (_, i) => i);

describe("rangeStats", () => {
  it("computes distance, time and averages for a sample range", () => {
    const streams: Streams = { t: second(5), dist: [0, 100, 200, 300, 400], hr: [140, 150, 160, 170, 150] };
    expect(rangeStats(streams, "running", 1, 3)).toMatchObject({
      distanceM: 200,
      movingS: 2,
      metrics: { hr: { avg: 160, max: 170 } },
    });
  });

  it("returns null for fewer than two samples", () => {
    const streams: Streams = { t: second(5), dist: [0, 100, 200, 300, 400], hr: [140, 150, 160, 170, 150] };
    expect(rangeStats(streams, "running", 2, 2)).toBeNull();
    expect(rangeStats(streams, "running", 3, 1)).toBeNull();
  });

  it("counts elevation gain with the 2 m hysteresis", () => {
    const streams: Streams = {
      t: second(7),
      dist: [0, 100, 200, 300, 400, 500, 600],
      alt: [100, 101, 103, 103.5, 106, 104, 100],
    };
    const stats = rangeStats(streams, "running", 0, 6);
    expect(stats?.elevationGainM).toBe(6);
    expect(stats?.metrics.alt).toBeUndefined();
    // One split that covers the whole fixture, so it counts the same climb.
    const splitGain = computeSplits(streams, 600).reduce((sum, s) => sum + s.elevGainM, 0);
    expect(stats?.elevationGainM).toBe(splitGain);
  });

  it("uses distance over moving time for pace and the best value as max", () => {
    // 30 s at 3 m/s, then 30 s at 5 m/s: 237 m in 59 s.
    const speed = second(60).map((i) => (i < 30 ? 3 : 5));
    const dist = speed.reduce<number[]>((acc, v, i) => [...acc, i === 0 ? 0 : acc[i - 1] + v], []);
    const streams: Streams = { t: second(60), dist, speed };
    const stats = rangeStats(streams, "running", 0, 59);
    expect(stats?.distanceM).toBe(237);
    expect(stats?.metrics.pace?.avg).toBeCloseTo((59 / 237) * 1000, 6);
    // The lowest pace, 1000 / 5 m/s, is the best one.
    expect(stats?.metrics.pace?.max).toBeCloseTo(200, 6);
  });

  it("uses distance over moving time for speed and the highest smoothed speed as max", () => {
    // 30 s at 2 m/s, then 30 s at 8 m/s on a bike.
    const speed = second(60).map((i) => (i < 30 ? 2 : 8));
    const dist = speed.reduce<number[]>((acc, v, i) => [...acc, i === 0 ? 0 : acc[i - 1] + v], []);
    const streams: Streams = { t: second(60), dist, speed };
    const stats = rangeStats(streams, "cycling", 0, 59);
    expect(stats?.distanceM).toBe(29 * 2 + 30 * 8);
    expect(stats?.metrics.speed?.avg).toBeCloseTo(((29 * 2 + 30 * 8) / 59) * 3.6, 6);
    expect(stats?.metrics.speed?.max).toBeCloseTo(8 * 3.6, 6);
  });

  it("handles a range of 150000 samples", () => {
    const n = 150000;
    const streams: Streams = { t: second(n), dist: second(n), hr: second(n).map((i) => 100 + (i % 50)) };
    expect(rangeStats(streams, "running", 0, n - 1)).toMatchObject({ metrics: { hr: { max: 149 } } });
  });

  it("leaves a metric with no samples in range as null", () => {
    const streams: Streams = { t: second(5), dist: [0, 100, 200, 300, 400], hr: [140, 150, null, null, 150] };
    expect(rangeStats(streams, "running", 2, 3)?.metrics.hr).toEqual({ avg: null, max: null });
  });

  it("has no elevation gain without altitude samples in the range", () => {
    const streams: Streams = {
      t: second(5),
      dist: [0, 100, 200, 300, 400],
      hr: [140, 150, 160, 170, 150],
      alt: [100, 105, null, null, null],
    };
    expect(rangeStats({ ...streams, alt: undefined }, "running", 0, 4)?.elevationGainM).toBeNull();
    expect(rangeStats(streams, "running", 2, 4)?.elevationGainM).toBeNull();
    expect(rangeStats(streams, "running", 0, 1)?.elevationGainM).toBe(5);
  });

  it("does not divide by zero inside a pause", () => {
    // The gap between samples 2 and 3 is a 300 s auto-pause with no distance covered.
    const streams: Streams = {
      t: [0, 1, 2, 302, 303],
      dist: [0, 100, 200, 200, 300],
      speed: [4, 4, 4, 4, 4],
    };
    const stats = rangeStats(streams, "running", 2, 3);
    expect(stats).toMatchObject({ distanceM: 0, movingS: 0 });
    expect(stats?.metrics.pace?.avg).toBeNull();
  });
});

describe("rangeCells", () => {
  const metric = (key: string) => {
    const found = metricsFor("running").find((m) => m.key === key);
    if (!found) throw new Error(`no ${key} metric`);
    return { metric: found };
  };
  const stats: RangeStats = {
    distanceM: 2500,
    movingS: 750,
    elevationGainM: 42.4,
    metrics: { hr: { avg: 151.4, max: 172 }, pace: { avg: 300, max: 272 } },
  };

  it("leads with distance, moving time and elevation gain", () => {
    expect(rangeCells(stats, [])).toEqual([
      { key: "distance", label: "Distance", value: "2.50 km" },
      { key: "moving", label: "Moving time", value: "12:30" },
      { key: "gain", label: "Elevation gain", value: "42 m" },
    ]);
  });

  it("adds one avg / max cell per metric, in the given order, in the metric's format", () => {
    const cells = rangeCells(stats, [metric("hr"), metric("pace")]);
    expect(cells.slice(3)).toEqual([
      { key: "hr", label: "Heart rate avg / max", value: "151 bpm / 172 bpm" },
      { key: "pace", label: "Pace avg / best", value: "5:00 /km / 4:32 /km" },
    ]);
  });

  it("says best for speed too", () => {
    const bike: RangeStats = { ...stats, metrics: { speed: { avg: 25, max: 40 } } };
    const speed = { metric: metricsFor("cycling").find((m) => m.key === "speed")! };
    expect(rangeCells(bike, [speed])[3]).toMatchObject({ label: "Speed avg / best", value: "25.0 km/h / 40.0 km/h" });
  });

  it("prints a dash for a missing value", () => {
    const partial: RangeStats = { ...stats, metrics: { hr: { avg: null, max: 172 }, pace: { avg: null, max: null } } };
    const cells = rangeCells(partial, [metric("hr"), metric("pace"), metric("power")]);
    expect(cells.slice(3).map((c) => c.value)).toEqual(["– / 172 bpm", "– / –", "– / –"]);
  });

  it("prints dashes everywhere without stats", () => {
    const cells = rangeCells(null, [metric("hr")]);
    expect(cells.map((c) => c.value)).toEqual(["–", "–", "–", "– / –"]);
  });

  it("prints a dash for a distance of zero, and for a gain that is unknown", () => {
    const noAlt: RangeStats = { distanceM: 0, movingS: 0, elevationGainM: null, metrics: {} };
    expect(rangeCells(noAlt, []).map((c) => c.value)).toEqual(["–", "0:00", "–"]);
    const flat: RangeStats = { ...noAlt, elevationGainM: 0 };
    expect(rangeCells(flat, [])[2].value).toBe("0 m");
  });
});
