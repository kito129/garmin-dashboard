import { describe, expect, it } from "vitest";
import type { Streams } from "../fit/parse";
import { currentLap, lapBars, lapRanges, lapWindow, type SampleRange } from "./lap-ranges";

const second = (n: number) => Array.from({ length: n }, (_, i) => i);

describe("lapRanges", () => {
  it("maps laps to sample index ranges by start time", () => {
    const streams: Streams = { t: second(301) };
    const laps = [
      { startTime: 0, totalElapsedTime: 100 },
      { startTime: 100000, totalElapsedTime: 200 },
    ];
    expect(lapRanges(laps, streams)).toEqual([
      [0, 100],
      [100, 300],
    ]);
  });

  it("measures offsets from the first lap's start, in epoch milliseconds", () => {
    const streams: Streams = { t: second(201) };
    const laps = [
      { startTime: 1785047378000, totalElapsedTime: 100.4 },
      { startTime: 1785047478000, totalElapsedTime: 100 },
    ];
    expect(lapRanges(laps, streams)).toEqual([
      [0, 100],
      [100, 200],
    ]);
  });

  it("skips a lap without a startTime", () => {
    const streams: Streams = { t: second(301) };
    const laps = [
      { totalElapsedTime: 50 },
      { startTime: 1000, totalElapsedTime: 100 },
      { startTime: "x" },
      { startTime: 101000, totalElapsedTime: 100 },
    ];
    // The origin is the first lap that has a startTime, so the second entry starts at sample 0.
    expect(lapRanges(laps, streams)).toEqual([
      [0, 100],
      [100, 200],
    ]);
  });

  it("uses the wall clock, so a pause inside a lap does not shift the next one", () => {
    // Samples 0..50 s, a 60 s pause, then 110..160 s.
    const t = [...second(51), ...second(51).map((s) => s + 110)];
    const streams: Streams = { t };
    const laps = [
      { startTime: 5000, totalElapsedTime: 50 },
      { startTime: 115000, totalElapsedTime: 50 },
    ];
    const ranges = lapRanges(laps, streams);
    expect(ranges[0]).toEqual([0, 50]);
    // Offset 110 s is the first sample after the pause (index 51), not index 50 + 1 by summing durations.
    expect(ranges[1]).toEqual([51, 101]);
    expect(t[ranges[1][0]]).toBe(110);
  });

  it("ends a lap at the next lap's start when it has no totalElapsedTime, and the last at the final sample", () => {
    const streams: Streams = { t: second(301) };
    const laps = [{ startTime: 0 }, { startTime: 100000 }, { startTime: 200000 }];
    expect(lapRanges(laps, streams)).toEqual([
      [0, 100],
      [100, 200],
      [200, 300],
    ]);
  });

  it("clamps a lap that runs past the last sample", () => {
    const streams: Streams = { t: second(101) };
    const laps = [
      { startTime: 0, totalElapsedTime: 60 },
      { startTime: 60000, totalElapsedTime: 500 },
      { startTime: 400000, totalElapsedTime: 10 },
    ];
    expect(lapRanges(laps, streams)).toEqual([
      [0, 60],
      [60, 100],
      [100, 100],
    ]);
  });

  it("returns an empty list for no laps or no t", () => {
    expect(lapRanges([], { t: second(10) })).toEqual([]);
    expect(lapRanges([{ startTime: 0, totalElapsedTime: 5 }], { t: [] })).toEqual([]);
    expect(lapRanges([{ totalElapsedTime: 5 }], { t: second(10) })).toEqual([]);
  });
});

describe("lapWindow", () => {
  it("turns a sample range into percentages of the x axis", () => {
    // Distance in km, uneven steps: the last sample is 10 km.
    const xs = [0, 1, 2.5, 5, 7.5, 10];
    expect(lapWindow([1, 3], xs)).toEqual({ start: 10, end: 50 });
    expect(lapWindow([0, 5], xs)).toEqual({ start: 0, end: 100 });
  });

  it("gives 0 and 100 when the x axis has no extent", () => {
    expect(lapWindow([1, 2], [0, 0, 0])).toEqual({ start: 0, end: 100 });
    expect(lapWindow([0, 0], [])).toEqual({ start: 0, end: 100 });
  });
});

describe("currentLap", () => {
  const ranges: SampleRange[] = [
    [0, 100],
    [100, 300],
    [300, 450],
  ];
  // Strictly increasing x, so only the index tolerance applies.
  const xs = second(451);

  it("finds the lap a zoom range matches within a few samples, else null", () => {
    expect(currentLap([100, 300], ranges, xs)).toBe(1);
    expect(currentLap([102, 298], ranges, xs)).toBe(1);
    expect(currentLap([110, 300], ranges, xs)).toBeNull();
    expect(currentLap(null, ranges, xs)).toBeNull();
    expect(currentLap([0, 100], [], xs)).toBeNull();
  });

  it("takes a tolerance", () => {
    expect(currentLap([110, 300], ranges, xs, 10)).toBe(1);
    expect(currentLap([101, 300], ranges, xs, 0)).toBeNull();
  });

  it("is still null for a custom range far from every lap", () => {
    expect(currentLap([40, 220], ranges, xs)).toBeNull();
  });

  it("matches a lap that starts on a leading plateau, where the zoom reads back the last sample of the run", () => {
    // Distance 0 for 8 samples while the GPS settles, then 1, 2, ...
    const plateau = [...Array(8).fill(0), ...Array.from({ length: 143 }, (_, i) => i + 1)];
    const laps: SampleRange[] = [
      [0, 100],
      [100, 150],
    ];
    const { start, end } = lapWindow(laps[0], plateau);
    expect(start).toBe(0);
    expect(end).toBeCloseTo((plateau[100] / plateau[150]) * 100);
    // The handler turns 0% back into the last index of the zero run.
    expect(currentLap([7, 100], laps, plateau)).toBe(0);
    expect(currentLap([100, 150], laps, plateau)).toBe(1);
  });

  it("marks both laps around a plateau on their boundary", () => {
    // x rises to 50, stands still for 10 samples (50 to 59), then rises again.
    const xsStop = [...second(51), ...Array(9).fill(50), ...Array.from({ length: 61 }, (_, i) => 51 + i)];
    const laps: SampleRange[] = [
      [0, 52],
      [54, 120],
    ];
    // Lap 0 ends at x 50 and reads back as the end of the run, sample 59; lap 1 starts at x 50 and does too.
    expect(currentLap([0, 59], laps, xsStop)).toBe(0);
    expect(currentLap([59, 120], laps, xsStop)).toBe(1);
    // A range that spans both laps is neither.
    expect(currentLap([0, 120], laps, xsStop)).toBeNull();
  });

  it("returns the closest lap when two match, not the first", () => {
    const laps: SampleRange[] = [
      [0, 100],
      [100, 200],
      [200, 200],
      [201, 201],
      [201, 300],
    ];
    expect(currentLap([201, 300], laps, xs)).toBe(4);
    // Lap 2 and lap 3 are both within 3 samples of this range; lap 3 is nearer.
    expect(currentLap([201, 201], laps, xs)).toBe(3);
  });
});

describe("lapBars", () => {
  it("gives each lap's left edge and width as fractions of a distance axis", () => {
    // Distance in km, uneven steps: the last sample is 10 km.
    const xs = [0, 1, 2.5, 5, 7.5, 10];
    expect(
      lapBars(
        [
          [0, 3],
          [3, 5],
        ],
        xs,
      ),
    ).toEqual([
      { left: 0, width: 0.5 },
      { left: 0.5, width: 0.5 },
    ]);
  });

  it("works on a time axis, where a pause stretches a lap", () => {
    // Seconds: 0..50, a pause, then 110..160.
    const xs = [...second(51), ...second(51).map((s) => s + 110)];
    const [first, secondBar] = lapBars(
      [
        [0, 50],
        [51, 101],
      ],
      xs,
    );
    expect(first.left).toBe(0);
    expect(first.width).toBeCloseTo(50 / 160);
    expect(secondBar.left).toBeCloseTo(110 / 160);
    expect(secondBar.width).toBeCloseTo(50 / 160);
  });

  it("makes the widths of contiguous laps add up to about 1", () => {
    const xs = second(301);
    const bars = lapBars(
      [
        [0, 100],
        [100, 200],
        [200, 300],
      ],
      xs,
    );
    expect(bars.reduce((sum, bar) => sum + bar.width, 0)).toBeCloseTo(1);
  });

  it("gives zeros when the x axis has no extent", () => {
    expect(lapBars([[1, 2]], [0, 0, 0])).toEqual([{ left: 0, width: 0 }]);
    expect(lapBars([[0, 0]], [])).toEqual([{ left: 0, width: 0 }]);
  });
});
