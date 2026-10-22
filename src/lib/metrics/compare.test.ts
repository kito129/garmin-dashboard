import { describe, expect, it } from "vitest";
import { deltaPercent, findSimilar, haversineM, parseIds } from "./compare";

const base = { id: 1, sport: "running", startUtc: 1, distanceM: 10_000, startLat: 46.1, startLon: 8.3 };

describe("haversineM", () => {
  it("measures short distances in meters", () => {
    // 0.001° of latitude is about 111 m.
    expect(haversineM(46.1, 8.3, 46.101, 8.3)).toBeCloseTo(111.2, 0);
  });
});

describe("findSimilar", () => {
  it("keeps same-sport activities starting nearby with a similar distance, newest first", () => {
    const candidates = [
      { ...base, id: 2, startUtc: 5, distanceM: 10_500 },
      { ...base, id: 3, startUtc: 9, startLat: 46.1015 },
      { ...base, id: 4, startUtc: 7, distanceM: 12_000 }, // too long
      { ...base, id: 5, startUtc: 8, startLat: 46.11 }, // ~1.1 km away
      { ...base, id: 6, startUtc: 8, sport: "cycling" },
      { ...base, id: 7, startUtc: 8, startLat: null },
      base,
    ];
    expect(findSimilar(base, candidates).map((c) => c.id)).toEqual([3, 2]);
  });

  it("returns nothing for activities without a start point", () => {
    expect(findSimilar({ ...base, startLat: null }, [{ ...base, id: 2 }])).toEqual([]);
  });
});

describe("deltaPercent", () => {
  it("compares against the reference", () => {
    expect(deltaPercent(110, 100)).toBeCloseTo(10);
    expect(deltaPercent(null, 100)).toBeNull();
    expect(deltaPercent(5, 0)).toBeNull();
  });
});

describe("parseIds", () => {
  it("accepts a comma list, drops junk and duplicates, and caps the count", () => {
    expect(parseIds("3, 1,abc,3,-2")).toEqual([3, 1]);
    expect(parseIds(["1,2", "3,4"])).toEqual([1, 2, 3]);
    expect(parseIds(undefined)).toEqual([]);
  });
});
