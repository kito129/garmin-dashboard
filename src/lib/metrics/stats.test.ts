import { describe, expect, it } from "vitest";
import { mean, median } from "./stats";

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
