import { describe, expect, it } from "vitest";
import type { Streams } from "../fit/parse";
import { averageSpeedMps, computeSplits, hrDomain, movingTime, splitIndexAtKm } from "./splits";
import { hrZonesFromSummary, zonesFromFit } from "./zones";

// 1 Hz samples at 4 m/s (2.5 km), HR rising one beat per second, steady climb of 0.5 m/s.
function run(seconds: number, pauseAt?: number): Streams {
  const t: number[] = [];
  const dist: number[] = [];
  const hr: number[] = [];
  const alt: number[] = [];
  for (let i = 0; i <= seconds; i++) {
    t.push(pauseAt !== undefined && i > pauseAt ? i + 300 : i);
    dist.push(i * 4);
    hr.push(120 + Math.floor(i / 100));
    alt.push(100 + i * 0.5);
  }
  return { t, dist, hr, alt };
}

describe("movingTime", () => {
  it("drops auto-pause gaps from the clock", () => {
    const streams = run(10, 5);
    expect(streams.t.at(-1)).toBe(310);
    // The step that spans the pause is dropped as a whole.
    expect(movingTime(streams).at(-1)).toBe(9);
  });
});

describe("computeSplits", () => {
  it("cuts full kilometers and keeps the remainder as a partial split", () => {
    const splits = computeSplits(run(625), 1000); // 2500 m

    expect(splits.map((s) => Math.round(s.distanceM))).toEqual([1000, 1000, 500]);
    expect(splits.map((s) => s.partial)).toEqual([false, false, true]);
    expect(splits[0].durationS).toBe(250);
    expect(splits[0].avgSpeedMps).toBeCloseTo(4);
    expect(splits[0].avgHr).toBeGreaterThan(120);
    expect(splits[0].elevGainM).toBeCloseTo(124, 0);
    expect(splits[0].elevLossM).toBe(0);
  });

  it("does not count a pause as split time", () => {
    const [first] = computeSplits(run(625, 100), 1000);
    expect(first.durationS).toBe(249);
  });

  it("ignores a tiny trailing fragment", () => {
    const splits = computeSplits(run(251), 1000); // 1004 m
    expect(splits).toHaveLength(1);
  });

  it("returns nothing without a distance stream", () => {
    expect(computeSplits({ t: [0, 1, 2], hr: [1, 2, 3] }, 1000)).toEqual([]);
  });
});

describe("split boundaries", () => {
  it("places contiguous splits on the absolute distance axis", () => {
    const splits = computeSplits(run(625), 1000);

    expect(splits[0].startM).toBe(0);
    expect(splits.slice(1).map((s) => s.startM)).toEqual(splits.slice(0, -1).map((s) => s.endM));
    expect(splits.at(-1)?.endM).toBe(2500);
  });

  it("starts at the first recorded distance, not at zero", () => {
    const streams = run(625);
    streams.dist = streams.dist!.map((d) => (d === null ? d : d + 500));
    const splits = computeSplits(streams, 1000);

    expect(splits[0].startM).toBe(500);
    expect(splits.at(-1)?.endM).toBe(3000);
  });

  it("skips leading samples without a distance", () => {
    const streams = run(625);
    streams.dist = streams.dist!.map((d, i) => (i === 0 ? null : d));
    const splits = computeSplits(streams, 1000);

    expect(splits[0].startM).toBe(4);
  });

  it("stays contiguous across a pause", () => {
    const splits = computeSplits(run(625, 100), 1000);

    expect(splits[1].startM).toBe(splits[0].endM);
  });
});

describe("averageSpeedMps", () => {
  it("averages the full splits and leaves the partial one out", () => {
    expect(averageSpeedMps(computeSplits(run(625), 1000))).toBeCloseTo(4);
  });

  it("is null when no split is complete", () => {
    expect(averageSpeedMps(computeSplits(run(300), 2000))).toBeNull();
    expect(averageSpeedMps([])).toBeNull();
  });
});

describe("hrDomain", () => {
  it("spans the splits with a heart rate, widened to a readable minimum", () => {
    const splits = computeSplits(run(625), 1000);
    const domain = hrDomain(splits);
    expect(domain?.max).toBeGreaterThan(domain?.min ?? Infinity);
    expect((domain?.max ?? 0) - (domain?.min ?? 0)).toBeGreaterThanOrEqual(8);
  });

  it("is null without any heart rate", () => {
    expect(hrDomain(computeSplits({ ...run(625), hr: undefined }, 1000))).toBeNull();
  });
});

describe("splitIndexAtKm", () => {
  const splits = computeSplits(run(625), 1000); // 0-1, 1-2, 2-2.5 km

  it("finds the split under a position", () => {
    expect(splitIndexAtKm(splits, 0)).toBe(0);
    expect(splitIndexAtKm(splits, 1.5)).toBe(1);
    expect(splitIndexAtKm(splits, 2.4)).toBe(2);
  });

  it("gives a shared boundary to the later split and keeps the final end inclusive", () => {
    expect(splitIndexAtKm(splits, 1)).toBe(1);
    expect(splitIndexAtKm(splits, 2.5)).toBe(2);
  });

  it("absorbs the rounding of a kilometers round trip at a boundary", () => {
    const [, second] = splits;
    expect(splitIndexAtKm(splits, (second.startM / 1000) * (1 - 1e-15))).toBe(1);
    expect(splitIndexAtKm(splits, (splits.at(-1)!.endM / 1000) * (1 + 1e-15))).toBe(2);
  });

  it("returns -1 outside the activity", () => {
    expect(splitIndexAtKm(splits, -0.1)).toBe(-1);
    expect(splitIndexAtKm(splits, 2.6)).toBe(-1);
    expect(splitIndexAtKm([], 1)).toBe(-1);
  });
});

describe("zones", () => {
  const timeInZone = [
    {
      referenceMesg: "session",
      timeInHrZone: [13.8, 23, 1072, 1395, 0, 0, 0],
      hrZoneHighBoundary: [99, 115, 137, 158, 178, 198],
      timeInPowerZone: [0.4, 911, 1331, 189, 67, 0, 0, 0],
      powerZoneHighBoundary: [208, 257, 288, 320, 368, 4000, null, null],
    },
    { referenceMesg: "lap", timeInHrZone: [1, 1, 1, 1, 1, 1, 1] },
  ];

  it("reads HR and power zones from the session entry, with time below zone 1", () => {
    const { hr, power } = zonesFromFit(timeInZone);
    expect(hr?.[0]).toEqual({ zone: 0, low: null, high: 99, seconds: 13.8 });
    expect(hr?.[3]).toEqual({ zone: 3, low: 137, high: 158, seconds: 1395 });
    expect(hr).toHaveLength(6);
    // Under a second below zone 1 is not worth a row.
    expect(power?.[0]).toEqual({ zone: 1, low: 208, high: 257, seconds: 911 });
    expect(power).toHaveLength(5);
  });

  it("falls back to the summary's hrTimeInZone fields", () => {
    expect(hrZonesFromSummary({ hrTimeInZone_2: 60 })?.[1].seconds).toBe(60);
    expect(hrZonesFromSummary({})).toBeNull();
    expect(zonesFromFit(null)).toEqual({ hr: null, power: null });
  });
});
