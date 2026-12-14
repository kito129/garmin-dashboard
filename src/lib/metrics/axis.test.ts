import { describe, expect, it } from "vitest";
import { fitRange, minorSplitNumber, niceRange, niceStep } from "./axis";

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

describe("minorSplitNumber", () => {
  const plot = 144; // a 180 px panel minus the 36 px for the title and axis

  it("puts a heart rate line every 5 bpm between the major lines", () => {
    expect(minorSplitNumber("hr", { min: 100, max: 180, interval: 20 }, plot)).toBe(4);
    expect(minorSplitNumber("hr", { min: 100, max: 175, interval: 25 }, plot)).toBe(5);
    expect(minorSplitNumber("hr", { min: 100, max: 130, interval: 10 }, plot)).toBe(2);
  });

  it("puts a pace line every 10 seconds between the major lines", () => {
    expect(minorSplitNumber("pace", { min: 300, max: 420, interval: 60 }, plot)).toBe(6);
    expect(minorSplitNumber("pace", { min: 300, max: 390, interval: 30 }, plot)).toBe(3);
  });

  it("adds nothing when the major step is not a whole number of minor steps", () => {
    expect(minorSplitNumber("hr", { min: 100, max: 115, interval: 5 }, plot)).toBeUndefined();
    expect(minorSplitNumber("pace", { min: 300, max: 345, interval: 15 }, plot)).toBeUndefined();
  });

  it("adds nothing when the lines would sit closer than 4 px", () => {
    // 900 s over 144 px is 1.6 px for 10 s.
    expect(minorSplitNumber("pace", { min: 0, max: 900, interval: 300 }, plot)).toBeUndefined();
    // The phone floor of 135 px leaves 99 px: 120 s per major step would give 2.75 px.
    expect(minorSplitNumber("pace", { min: 240, max: 600, interval: 120 }, 99)).toBeUndefined();
  });

  it("is for pace and heart rate only", () => {
    expect(minorSplitNumber("power", { min: 150, max: 300, interval: 50 }, plot)).toBeUndefined();
  });
});
