import { describe, expect, it } from "vitest";
import { nearestIndex, rollingMean } from "./series";

describe("rollingMean", () => {
  it("averages a centered window and shrinks it at the edges", () => {
    expect(rollingMean([1, 2, 3, 4, 5], 3)).toEqual([1.5, 2, 3, 4, 4.5]);
  });

  it("skips gaps and keeps them as gaps", () => {
    expect(rollingMean([2, null, 4, 6], 3)).toEqual([2, null, 5, 5]);
  });

  it("returns the input for a window of 1", () => {
    const values = [1, null, 3];
    expect(rollingMean(values, 1)).toBe(values);
  });
});

describe("nearestIndex", () => {
  it("finds the last x at or before the target", () => {
    const xs = [0, 1, 2.5, 4];
    expect(nearestIndex(xs, 2.6)).toBe(2);
    expect(nearestIndex(xs, -1)).toBe(0);
    expect(nearestIndex(xs, 10)).toBe(3);
  });
});
