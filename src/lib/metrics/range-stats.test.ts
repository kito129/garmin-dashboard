import { describe, expect, it } from "vitest";
import type { Streams } from "../fit/parse";
import { rangeStats } from "./range-stats";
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
