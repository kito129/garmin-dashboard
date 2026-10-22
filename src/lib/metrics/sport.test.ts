import { describe, expect, it } from "vitest";
import { hasRoute, sportFromTypeKey, typeLabel } from "./sport";

describe("sportFromTypeKey", () => {
  it.each([
    ["running", "running"],
    ["trail_running", "running"],
    ["track_running", "running"],
    ["treadmill_running", "running"],
    ["cycling", "cycling"],
    ["mountain_biking", "cycling"],
    ["e_bike_fitness", "cycling"],
    ["lap_swimming", "swimming"],
    ["open_water_swimming", "swimming"],
    ["hiking", "hiking"],
    ["walking", "hiking"],
    ["paddelball", "racket"],
    ["tennis_v2", "racket"],
    ["strength_training", "strength"],
    ["yoga", "mindbody"],
    ["pilates", "mindbody"],
    ["multi_sport", "other"],
    ["something_new", "other"],
  ])("%s -> %s", (typeKey, sport) => {
    expect(sportFromTypeKey(typeKey)).toBe(sport);
  });
});

describe("typeLabel", () => {
  it("uses friendly names for known types and capitalizes the rest", () => {
    expect(typeLabel("paddelball")).toBe("Padel");
    expect(typeLabel("e_bike_fitness")).toBe("E-bike");
    expect(typeLabel("indoor_cardio")).toBe("Indoor cardio");
  });
});

describe("hasRoute", () => {
  it("is true only for outdoor movement sports", () => {
    expect(hasRoute("running")).toBe(true);
    expect(hasRoute("racket")).toBe(false);
    expect(hasRoute("swimming")).toBe(false);
  });
});
