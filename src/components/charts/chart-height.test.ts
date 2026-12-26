import { describe, expect, it } from "vitest";
import { MOBILE_BREAKPOINT } from "@/hooks/use-mobile";
import { chartHeight, dailyHeight, MIN_DAILY_HEIGHT, MIN_PANEL_HEIGHT, type HeightPreset } from "./chart-height";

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

describe("dailyHeight", () => {
  it("dailyHeight keeps the base on a desktop and takes 40 px off on a phone, never below the minimum", () => {
    expect(MIN_DAILY_HEIGHT).toBe(160);
    for (const base of [220, 280, 170, 132]) expect(dailyHeight(base, MOBILE_BREAKPOINT)).toBe(base);
    expect(dailyHeight(220, 767)).toBe(180);
    expect(dailyHeight(280, 767)).toBe(240);
    expect(dailyHeight(170, 767)).toBe(160);
    expect(dailyHeight(170, 768)).toBe(170);
  });

  it("dailyHeight never grows a base at or under the minimum on a phone", () => {
    expect(dailyHeight(132, 767)).toBe(132);
    expect(dailyHeight(MIN_DAILY_HEIGHT, 390)).toBe(MIN_DAILY_HEIGHT);
    expect(dailyHeight(132, 1280)).toBe(132);
  });
});
