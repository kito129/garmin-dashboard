import { describe, expect, it } from "vitest";
import { formatField } from "./format-field";

describe("formatField", () => {
  it("formats each kind from SI values", () => {
    expect(formatField("paceS", 312)).toBe("5:12 /km");
    expect(formatField("distanceM", 10_460)).toBe("10.5 km");
    expect(formatField("movingS", 3725)).toBe("1:02:05");
    expect(formatField("day", 20_454)).toBe("1 Jan 2026");
    expect(formatField("avgHr", 151.6)).toBe("152 bpm");
    expect(formatField("verticalRatio", 7.46)).toBe("7.5%");
    expect(formatField("ef", 1.2345)).toBe("1.23");
  });

  it("appends the unit of a plain number", () => {
    expect(formatField("avgCadence", 180)).toBe("180 spm");
    expect(formatField("elevGainM", 523.4)).toBe("523.4 m");
    expect(formatField("gctMs", 241)).toBe("241 ms");
    expect(formatField("avgPowerW", 312)).toBe("312 W");
    expect(formatField("restDays", 3)).toBe("3 days");
  });

  it("uses the singular for one day", () => {
    expect(formatField("restDays", 1)).toBe("1 day");
    expect(formatField("restDays", 2)).toBe("2 days");
  });

  it("groups the thousands of steps", () => {
    expect(formatField("steps", 1_234_567)).toBe("1,234,567 steps");
  });
});
