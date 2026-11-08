import { describe, expect, it } from "vitest";
import type { Streams } from "@/lib/fit/parse";
import { colorRange, metricsFor, recordedMetrics, robustRange, xAxisFor } from "./stream-metrics";

const keys = (sport: Parameters<typeof metricsFor>[0]) => metricsFor(sport).map((m) => m.key);

describe("metricsFor", () => {
  it("gives a run pace, the running dynamics and elevation", () => {
    expect(keys("running")).toEqual(["pace", "hr", "power", "cadence", "vo", "gct", "vr", "stride", "alt"]);
  });

  it("gives a ride speed and no running dynamics", () => {
    expect(keys("cycling")).toEqual(["speed", "hr", "power", "cadence", "alt"]);
  });

  it("keeps the running dynamics to running", () => {
    expect(keys("hiking")).not.toContain("vo");
  });

  it("gives a swim neither pace nor speed nor elevation", () => {
    expect(keys("swimming")).toEqual(["hr", "power", "cadence"]);
  });

  it("marks pace as lower-is-better", () => {
    expect(metricsFor("running").find((m) => m.key === "pace")?.inverse).toBe(true);
  });

  it("keeps running dynamics in FIT units and converts only the labels", () => {
    const streams: Streams = {
      t: [0, 1, 2],
      vo: [96, 0, 96],
      gct: [263, 263, 263],
      vr: [8.8, 8.8, 8.8],
      stride: [1080, 1080, 1080],
    };
    const byKey = Object.fromEntries(metricsFor("running").map((m) => [m.key, m]));
    // A zero means the pod did not report; it is dropped, not averaged in.
    expect(byKey.vo.extract(streams)).toEqual([96, null, 96]);
    expect(byKey.vo.format(96)).toBe("9.6 cm");
    expect(byKey.gct.format(263)).toBe("263 ms");
    expect(byKey.vr.format(8.8)).toBe("8.8 %");
    expect(byKey.stride.format(1080)).toBe("1.08 m");
  });
});

describe("recordedMetrics", () => {
  it("keeps only the metrics with a value somewhere", () => {
    const streams: Streams = { t: [0, 1], hr: [120, 121], power: [null, null] };
    expect(recordedMetrics(streams, "cycling").map(({ metric }) => metric.key)).toEqual(["hr"]);
  });
});

describe("robustRange", () => {
  it("clips the outer 2% so one spike does not flatten the range", () => {
    const values = [...Array.from({ length: 100 }, (_, i) => 100 + (i % 20)), 400];
    const range = robustRange(values)!;
    expect(range.max).toBeLessThan(200);
    expect(range.min).toBeLessThanOrEqual(100);
  });

  it("is undefined without values", () => {
    expect(robustRange([null, null])).toBeUndefined();
  });
});

describe("colorRange", () => {
  it("spans the 5th to 95th percentile, unrounded", () => {
    const values = Array.from({ length: 100 }, (_, i) => 300 + i);
    expect(colorRange(values)).toEqual({ min: 305, max: 394 });
  });
});

describe("xAxisFor", () => {
  const streams: Streams = { t: [0, 1, 2], dist: [0, null, 20] };

  it("uses kilometres for a route sport, carrying a missing distance forward", () => {
    expect(xAxisFor(streams, "running", "distance")).toEqual([0, 0, 0.02]);
  });

  it("falls back to moving time where distance has no meaning", () => {
    expect(xAxisFor(streams, "swimming", "distance")).toEqual([0, 1 / 60, 2 / 60]);
  });
});
