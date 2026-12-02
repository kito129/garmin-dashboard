import { describe, expect, it } from "vitest";
import { formatField } from "./format-field";

describe("formatField", () => {
  it("formats each kind from SI values", () => {
    expect(formatField("pace", 312)).toBe("5:12 /km");
    expect(formatField("km", 10_460)).toBe("10.5 km");
    expect(formatField("duration", 3725)).toBe("1:02:05");
    expect(formatField("date", 20_454)).toBe("1 Jan 2026");
    expect(formatField("hr", 151.6)).toBe("152 bpm");
    expect(formatField("percent", 7.46)).toBe("7.5%");
    expect(formatField("number", 1.2345)).toBe("1.23");
    expect(formatField("number", 180)).toBe("180");
  });
});
