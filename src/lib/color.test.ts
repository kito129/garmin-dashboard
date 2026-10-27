import { describe, expect, it } from "vitest";
import { valueDomain } from "./color";

describe("valueDomain", () => {
  it("spans the non-null values", () => {
    expect(valueDomain([null, 140, 160, null, 150], 8)).toEqual({ min: 140, max: 160 });
  });

  it("returns null when there is nothing to scale", () => {
    expect(valueDomain([], 8)).toBeNull();
    expect(valueDomain([null, null], 8)).toBeNull();
  });

  it("widens a span narrower than the minimum around its midpoint", () => {
    expect(valueDomain([150, 150], 8)).toEqual({ min: 146, max: 154 });
    expect(valueDomain([148, 152], 8)).toEqual({ min: 146, max: 154 });
  });
});
