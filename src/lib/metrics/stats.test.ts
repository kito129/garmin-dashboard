import { describe, expect, it } from "vitest";
import { linearFit, mean, median } from "./stats";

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
