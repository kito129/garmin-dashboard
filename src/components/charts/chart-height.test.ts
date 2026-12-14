import { describe, expect, it } from "vitest";
import { MOBILE_BREAKPOINT } from "@/hooks/use-mobile";
import { chartHeight, MIN_PANEL_HEIGHT, type HeightPreset } from "./chart-height";

const PRESETS: HeightPreset[] = ["compact", "normal", "tall"];

describe("chartHeight", () => {
  it("chartHeight gives a phone panel at least the minimum height and a tall preset more", () => {
    expect(chartHeight("panel", 390, "normal")).toBeGreaterThanOrEqual(MIN_PANEL_HEIGHT);
    expect(chartHeight("panel", 1280, "normal")).toBeGreaterThan(chartHeight("panel", 390, "normal"));
    expect(chartHeight("panel", 390, "tall")).toBeGreaterThan(chartHeight("panel", 390, "normal"));
  });

  it("switches from the phone to the desktop value at the mobile breakpoint", () => {
    expect(MOBILE_BREAKPOINT).toBe(768);
    expect(chartHeight("panel", 768, "normal")).toBe(180);
    expect(chartHeight("panel", 767, "normal")).toBe(135);
    expect(chartHeight("panel", 768, "tall")).toBe(240);
    expect(chartHeight("panel", 767, "tall")).toBe(180);
  });

  it("never goes below the minimum panel height at any width", () => {
    for (const preset of PRESETS) {
      for (const width of [320, 390, 767, 768, 1024, 1920]) {
        expect(chartHeight("panel", width, preset)).toBeGreaterThanOrEqual(MIN_PANEL_HEIGHT);
      }
    }
  });
});
