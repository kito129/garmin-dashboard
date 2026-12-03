import { describe, expect, it } from "vitest";
import { histogram, linearFit, mean, median, quantile, stdev } from "./stats";

describe("stats", () => {
  it("takes the middle value, or the average of the two in the middle", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });
  it("has nothing to say about no values", () => {
    expect(median([])).toBeNull();
    expect(mean([])).toBeNull();
    expect(mean([2, 4])).toBe(3);
  });
});

describe("linearFit", () => {
  it("fits a line through the points with r2", () => {
    expect(
      linearFit([
        [0, 1],
        [1, 3],
        [2, 5],
      ]),
    ).toEqual({ slope: 2, intercept: 1, r2: 1 });
  });
  it("is null with fewer than 2 distinct x values", () => {
    expect(
      linearFit([
        [1, 1],
        [1, 2],
      ]),
    ).toBeNull();
    expect(linearFit([])).toBeNull();
  });
  it("has r2 1 for a flat line", () => {
    expect(
      linearFit([
        [0, 4],
        [1, 4],
        [2, 4],
      ]),
    ).toEqual({ slope: 0, intercept: 4, r2: 1 });
  });
  it("is null when every x is the same, even a float like 0.1", () => {
    expect(
      linearFit([
        [0.1, 1],
        [0.1, 2],
        [0.1, 3],
      ]),
    ).toBeNull();
  });
  it("has slope 0 and r2 1 when every y is the same float", () => {
    const fit = linearFit([
      [0, 0.1],
      [1, 0.1],
      [2, 0.1],
    ]);
    expect(fit?.slope).toBe(0);
    expect(fit?.r2).toBe(1);
  });
  it("has an r2 below 1 for scattered points", () => {
    const fit = linearFit([
      [0, 0],
      [1, 2],
      [2, 1],
      [3, 3],
    ]);
    expect(fit?.slope).toBeCloseTo(0.8);
    expect(fit?.r2).toBeGreaterThan(0);
    expect(fit?.r2).toBeLessThan(1);
  });
});

describe("stdev", () => {
  it("is the sample standard deviation (n - 1)", () => {
    expect(stdev([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2.13809, 5);
  });
  it("needs two values", () => {
    expect(stdev([])).toBeNull();
    expect(stdev([5])).toBeNull();
  });
});

describe("quantile", () => {
  it("interpolates linearly between ranks", () => {
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(quantile([4, 1, 3, 2], 0.9)).toBeCloseTo(3.7);
    expect(quantile([1, 2, 3, 4], 0)).toBe(1);
    expect(quantile([1, 2, 3, 4], 1)).toBe(4);
  });
  it("has nothing to say about no values", () => {
    expect(quantile([], 0.5)).toBeNull();
    expect(quantile([7], 0.3)).toBe(7);
  });
});

describe("histogram", () => {
  it("keeps empty bins and starts at a multiple of the width", () => {
    expect(histogram([3.6, 4.2, 9.9], 2)).toEqual([
      { from: 2, to: 4, count: 1 },
      { from: 4, to: 6, count: 1 },
      { from: 6, to: 8, count: 0 },
      { from: 8, to: 10, count: 1 },
    ]);
  });
  it("gives one bin for one value and none for no values", () => {
    expect(histogram([5], 2)).toEqual([{ from: 4, to: 6, count: 1 }]);
    expect(histogram([4], 2)).toEqual([{ from: 4, to: 6, count: 1 }]);
    expect(histogram([], 2)).toEqual([]);
  });
});
