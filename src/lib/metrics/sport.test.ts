import { describe, expect, it } from "vitest";
import { filterBySport, hasRoute, isSportFilter, type Sport, sportFromTypeKey, sportsIn, typeLabel } from "./sport";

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

describe("sport filter", () => {
  const items = (sports: Sport[]) => sports.map((sport, id) => ({ id, sport }));

  it("recognises 'all' and each sport, and nothing else", () => {
    expect(["all", "running", "mindbody"].every(isSportFilter)).toBe(true);
    expect(isSportFilter("football")).toBe(false);
    expect(isSportFilter("toString")).toBe(false);
    expect(isSportFilter(null)).toBe(false);
  });

  it("keeps everything for 'all' and only the chosen sport otherwise", () => {
    const list = items(["running", "cycling", "running", "swimming"]);
    expect(filterBySport(list, "all")).toBe(list);
    expect(filterBySport(list, "running").map((i) => i.id)).toEqual([0, 2]);
    expect(filterBySport(list, "hiking")).toEqual([]);
  });

  it("lists the sports present once each, in the usual stacking order", () => {
    expect(sportsIn(items(["swimming", "running", "swimming", "cycling"]))).toEqual(["running", "cycling", "swimming"]);
    expect(sportsIn([])).toEqual([]);
  });
});
