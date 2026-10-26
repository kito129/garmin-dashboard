import { describe, expect, it } from "vitest";
import { fitRange, niceRange, niceStep } from "./axis";

// The expected ranges below were captured from the chart code before it moved here, so these tests
// pin the panels of the Data chart and Compare to what they drew.
describe("niceRange", () => {
  it("rounds to clean ticks for ordinary values", () => {
    expect(niceRange(110, 169)).toEqual({ min: 100, max: 180, interval: 20 }); // heart rate
    expect(niceRange(150, 269)).toEqual({ min: 150, max: 300, interval: 50 }); // power
  });

  it("steps pace in clock-friendly seconds", () => {
    expect(niceRange(300, 417, true)).toEqual({ min: 300, max: 420, interval: 60 });
    expect(niceRange(240, 716, true)).toEqual({ min: 0, max: 900, interval: 300 });
  });

  it("opens up a range that has no width", () => {
    expect(niceRange(150, 150)).toEqual({ min: 149.5, max: 150.5, interval: 0.5 });
    expect(niceRange(4, 4)).toEqual({ min: 3.5, max: 4.5, interval: 0.5 });
  });

  it("handles values below one", () => {
    expect(niceRange(0.2, 0.4)).toEqual({ min: 0, max: 0.5, interval: 0.5 });
  });
});

describe("niceStep", () => {
  it("picks the first clean step that covers the raw one", () => {
    expect(niceStep(60, 3, false)).toBe(20);
    expect(niceStep(80, 3, true)).toBe(30);
    expect(niceStep(1e6, 3, true)).toBe(3600);
  });
});

describe("fitRange", () => {
  it("spans the true minimum and maximum, nulls ignored", () => {
    expect(fitRange([null, 100, null, 130, 160, null, 190])).toEqual({ min: 100, max: 200, interval: 50 });
  });

  it("keeps an extreme value that a percentile trim would drop", () => {
    const values = [...Array.from({ length: 59 }, (_, i) => 200 + i), 20];
    const range = fitRange(values)!;
    expect(range.min).toBeLessThanOrEqual(20);
    expect(range.max).toBeGreaterThanOrEqual(258);
  });

  it("is null when there is nothing to fit", () => {
    expect(fitRange([])).toBeNull();
    expect(fitRange([null, null])).toBeNull();
  });
});
