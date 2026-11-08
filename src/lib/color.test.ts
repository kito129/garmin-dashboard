import { describe, expect, it } from "vitest";
import { rampColor, valueDomain } from "./color";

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

describe("rampColor", () => {
  const ramp = ["#000000", "#ff0000", "#ffffff"];

  it("hits the stops at their positions", () => {
    expect(rampColor(ramp, 0)).toBe("#000000");
    expect(rampColor(ramp, 0.5)).toBe("#ff0000");
    expect(rampColor(ramp, 1)).toBe("#ffffff");
  });

  it("blends between neighbors and clamps outside 0..1", () => {
    expect(rampColor(ramp, 0.25)).toBe("#800000");
    expect(rampColor(ramp, -1)).toBe("#000000");
    expect(rampColor(ramp, 2)).toBe("#ffffff");
  });

  it("returns the only stop of a one-color ramp", () => {
    expect(rampColor(["#123456"], 0.7)).toBe("#123456");
  });
});
