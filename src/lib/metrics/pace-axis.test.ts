import { describe, expect, it } from "vitest";
import { paceMinorSpeeds, paceSpeedAxis, paceTickSpeeds, paceToSpeed, speedToPace } from "./pace-axis";

describe("paceToSpeed", () => {
  it("turns seconds per kilometre into metres per second", () => {
    expect(paceToSpeed(300)).toBeCloseTo(1000 / 300);
    expect(speedToPace(paceToSpeed(300))).toBeCloseTo(300);
  });

  it("gives a faster pace a higher speed", () => {
    expect(paceToSpeed(270)).toBeGreaterThan(paceToSpeed(330));
  });
});

describe("paceTickSpeeds", () => {
  it("places round min/km ticks on a speed axis", () => {
    expect(paceTickSpeeds(240, 360, 30)).toEqual([1000 / 360, 1000 / 330, 1000 / 300, 1000 / 270, 1000 / 240]);
  });

  it("goes from the slowest tick up to the fastest", () => {
    const ticks = paceTickSpeeds(240, 360, 30);
    expect([...ticks].sort((a, b) => a - b)).toEqual(ticks);
  });
});

describe("paceSpeedAxis", () => {
  // 4:00 to 6:00 /km in whole seconds, one sample each.
  const paces = Array.from({ length: 121 }, (_, i) => 240 + i);

  it("covers the paces with round min/km ticks, slow end at the bottom", () => {
    const axis = paceSpeedAxis(paces, 300)!;
    expect(axis.min).toBeLessThanOrEqual(paceToSpeed(360));
    expect(axis.max).toBeGreaterThanOrEqual(paceToSpeed(240));
    // Every tick is a whole number of 5 s: the distance to the nearest multiple of 5 is zero.
    for (const tick of axis.ticks)
      expect(Math.abs(speedToPace(tick) - 5 * Math.round(speedToPace(tick) / 5))).toBeLessThan(1e-6);
    expect(axis.ticks[0]).toBeCloseTo(axis.min);
    expect(axis.ticks.at(-1)).toBeCloseTo(axis.max);
  });

  it("is not stretched by a stop: a few very slow samples stay outside the axis", () => {
    const withStop = [...paces, ...Array.from({ length: 2 }, () => 1700)];
    expect(paceSpeedAxis(withStop, 300)!.min).toBeCloseTo(paceSpeedAxis(paces, 300)!.min, 6);
  });

  it("keeps a wide range finite, with round paces thinned to what the plot can label", () => {
    // A trail run with walked climbs: 4:30 to 25:00 /km. Even steps would start at 0 s/km, an infinite speed.
    const trail = Array.from({ length: 101 }, (_, i) => 270 + (i * (1500 - 270)) / 100);
    const axis = paceSpeedAxis(trail, 144)!;
    expect(Number.isFinite(axis.min) && Number.isFinite(axis.max)).toBe(true);
    expect(axis.min).toBeGreaterThan(0);
    expect(axis.min).toBeLessThanOrEqual(paceToSpeed(1500));
    expect(axis.max).toBeGreaterThanOrEqual(paceToSpeed(270));
    expect(axis.ticks.length).toBeGreaterThanOrEqual(3);
    expect(axis.ticks.length).toBeLessThanOrEqual(8);
    expect(axis.ticks[0]).toBeCloseTo(axis.min);
    expect(axis.ticks.at(-1)).toBeCloseTo(axis.max);
    for (const tick of axis.ticks) expect(Number.isFinite(tick) && tick > 0).toBe(true);
    // Labels never sit closer than the plot can show.
    for (let i = 1; i < axis.ticks.length; i++)
      expect((144 * (axis.ticks[i] - axis.ticks[i - 1])) / (axis.max - axis.min)).toBeGreaterThanOrEqual(20);
    // Even minor lines are not drawn on an uneven set of ticks.
    expect(axis.interval).toBeUndefined();
  });

  it("has nothing to draw without values", () => {
    expect(paceSpeedAxis([null, null], 300)).toBeUndefined();
  });
});

describe("paceMinorSpeeds", () => {
  it("puts a thin line every 10 s between the round ticks", () => {
    const speeds = paceMinorSpeeds(240, 360, 30, 300);
    expect(speeds.map(speedToPace).map(Math.round)).toEqual([350, 340, 320, 310, 290, 280, 260, 250]);
  });

  it("draws none when the major step is not a whole number of minor steps", () => {
    expect(paceMinorSpeeds(240, 345, 15, 300)).toEqual([]);
  });

  it("draws none when the lines would blur into a tint", () => {
    expect(paceMinorSpeeds(240, 360, 30, 20)).toEqual([]);
  });
});
