import { describe, expect, it } from "vitest";
import { addDays, addMonths, daysBetween } from "./dates";

describe("addDays and daysBetween", () => {
  it("move across month ends and agree with each other", () => {
    expect(addDays("2026-10-31", 1)).toBe("2026-11-01");
    expect(daysBetween("2026-10-26", addDays("2026-10-26", 45))).toBe(45);
  });
});

describe("addMonths", () => {
  it("moves by whole months, forward and back", () => {
    expect(addMonths("2026-10-26", -3)).toBe("2026-07-26");
    expect(addMonths("2026-10-26", 3)).toBe("2027-01-26");
  });

  it("wraps the year in both directions", () => {
    expect(addMonths("2026-01-15", -1)).toBe("2025-12-15");
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-15");
    expect(addMonths("2026-10-26", -12)).toBe("2025-10-26");
  });

  it("clamps to the end of a shorter month instead of spilling into the next", () => {
    expect(addMonths("2026-08-31", -6)).toBe("2026-02-28");
    expect(addMonths("2026-03-31", -1)).toBe("2026-02-28");
    expect(addMonths("2024-03-31", -1)).toBe("2024-02-29");
  });
});
