import { describe, expect, it } from "vitest";
import { explorerRangeStart, isRangeKey, rangeFrom, rangeStart } from "./range";

const runs = [
  { startLocal: "2026-09-01 07:00:00" },
  { startLocal: "2025-11-20 18:30:00" },
  { startLocal: "2026-02-03 06:00:00" },
];

describe("rangeStart", () => {
  it("goes back whole months from today", () => {
    expect(rangeStart("3", runs, "2026-10-26")).toBe("2026-07-26");
    expect(rangeStart("6", runs, "2026-10-26")).toBe("2026-04-26");
    expect(rangeStart("12", runs, "2026-10-26")).toBe("2025-10-26");
  });

  it("clamps at a month end", () => {
    expect(rangeStart("6", runs, "2026-08-31")).toBe("2026-02-28");
  });

  it("starts 'all' at the earliest activity whatever the order", () => {
    expect(rangeStart("all", runs, "2026-10-26")).toBe("2025-11-20");
    expect(rangeStart("all", [...runs].reverse(), "2026-10-26")).toBe("2025-11-20");
  });

  it("falls back to a year back when there is nothing to start from", () => {
    expect(rangeStart("all", [], "2026-10-26")).toBe("2025-10-26");
  });
});

describe("isRangeKey", () => {
  it("accepts only the known ranges", () => {
    expect(["3", "6", "12", "all"].every(isRangeKey)).toBe(true);
    expect(isRangeKey("7")).toBe(false);
    expect(isRangeKey(6)).toBe(false);
    expect(isRangeKey(null)).toBe(false);
    // Inherited property names must not pass for a range (a hand-edited localStorage value).
    expect(["toString", "constructor", "__proto__"].some(isRangeKey)).toBe(false);
  });
});

describe("rangeFrom", () => {
  it("goes back whole months from today and leaves 'all' to the server", () => {
    expect(rangeFrom("3", "2026-10-26")).toBe("2026-07-26");
    expect(rangeFrom("6", "2026-08-31")).toBe("2026-02-28");
    expect(rangeFrom("12", "2026-10-26")).toBe("2025-10-26");
    expect(rangeFrom("all", "2026-10-26")).toBeUndefined();
  });
});

describe("explorerRangeStart", () => {
  it("goes back whole days from today", () => {
    expect(explorerRangeStart("30", "2026-03-01")).toBe("2026-01-30");
    expect(explorerRangeStart("90", "2026-03-01")).toBe("2025-12-01");
    expect(explorerRangeStart("365", "2026-03-01")).toBe("2025-03-01");
  });

  it("starts 'ytd' on the first of January of today's year", () => {
    expect(explorerRangeStart("ytd", "2026-01-01")).toBe("2026-01-01");
    expect(explorerRangeStart("ytd", "2026-11-18")).toBe("2026-01-01");
  });

  it("leaves 'all' to the server", () => {
    expect(explorerRangeStart("all", "2026-03-01")).toBeUndefined();
  });
});
