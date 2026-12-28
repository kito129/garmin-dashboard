import { describe, expect, it } from "vitest";
import { windowLabel } from "./format-window";

describe("windowLabel", () => {
  it("names a window in weeks, or in days", () => {
    expect(windowLabel(28)).toBe("4 weeks");
    expect(windowLabel(7)).toBe("1 week");
    expect(windowLabel(10)).toBe("10 days");
    expect(windowLabel(1)).toBe("1 day");
  });
});
