import { describe, expect, it } from "vitest";
import { calendarWeeks, shiftAnchor } from "@/lib/training/calendar";

describe("calendarWeeks", () => {
  it("for a month returns every Monday that touches it", () => {
    expect(calendarWeeks("2026-12-15", "month")).toEqual([
      "2026-11-30",
      "2026-12-07",
      "2026-12-14",
      "2026-12-21",
      "2026-12-28",
    ]);
  });
  it("for 4 weeks starts at the anchor's week", () => {
    expect(calendarWeeks("2026-12-15", "4w")).toEqual(["2026-12-14", "2026-12-21", "2026-12-28", "2027-01-04"]);
  });
  it("for a week is the anchor's Monday", () => {
    expect(calendarWeeks("2026-12-15", "week")).toEqual(["2026-12-14"]);
  });
  it("a 28-day month starting on Monday has 4 weeks", () => {
    expect(calendarWeeks("2027-02-10", "month")).toEqual(["2027-02-01", "2027-02-08", "2027-02-15", "2027-02-22"]);
  });
  it("a month starting on Sunday has 6 weeks", () => {
    expect(calendarWeeks("2027-08-01", "month")).toHaveLength(6);
    expect(calendarWeeks("2027-08-01", "month")[0]).toBe("2027-07-26");
  });
});

describe("shiftAnchor", () => {
  it("moves by a month from the 31st and across the year", () => {
    expect(shiftAnchor("2027-01-31", "month", 1)).toBe("2027-02-01");
    expect(shiftAnchor("2026-12-15", "month", 1)).toBe("2027-01-01");
    expect(shiftAnchor("2026-12-15", "month", -1)).toBe("2026-11-01");
  });
  it("moves by four weeks or by one", () => {
    expect(shiftAnchor("2026-12-15", "4w", 1)).toBe("2027-01-11");
    expect(shiftAnchor("2026-12-15", "week", -1)).toBe("2026-12-07");
  });
});
