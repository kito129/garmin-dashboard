import { describe, expect, it } from "vitest";
import { CHART_PALETTES } from "@/lib/chart-theme";
import { heartOption } from "./heart-option";

const palette = CHART_PALETTES.light;
const t0 = Date.UTC(2026, 11, 20, 10, 30);
const heartRate: [number, number][] = [
  [t0, 60],
  [t0 + 60_000, 120],
];

type Built = {
  series: { markLine?: { data: { yAxis: number }[]; label: { formatter: string } } }[];
  yAxis: { min?: number; max?: number };
  tooltip: { formatter: (p: unknown) => string; confine?: boolean; alwaysShowContent?: boolean };
};
const build = (restingHr: number | null | undefined, touch = false, data = heartRate) =>
  heartOption({ palette, heartRate: data, restingHr, touch }) as unknown as Built;

describe("heartOption", () => {
  it("heartOption draws the resting heart rate markLine", () => {
    const line = build(52).series[0].markLine!;
    expect(line.data[0].yAxis).toBe(52);
    expect(line.label.formatter).toBe("Resting 52");
    expect(build(null).series[0].markLine).toBeUndefined();
    expect(build(undefined).series[0].markLine).toBeUndefined();
  });

  it("heartOption keeps the resting line inside the y axis and leaves the rounding to the chart otherwise", () => {
    // The data runs from 60 to 120.
    const below = build(52).yAxis;
    expect(below.min).toBe(52);
    expect(below.max).toBeUndefined();
    const inside = build(80).yAxis;
    expect(inside.min).toBeUndefined();
    expect(inside.max).toBeUndefined();
    const above = build(130).yAxis;
    expect(above.max).toBe(130);
    expect(above.min).toBeUndefined();
    const none = build(null).yAxis;
    expect(none.min).toBeUndefined();
    expect(none.max).toBeUndefined();
  });

  it("heartOption tooltip shows the time and the value", () => {
    const { formatter } = build(52).tooltip;
    const html = formatter([{ value: [t0, 71] }]);
    expect(html).toContain("71 bpm");
    expect(html).toMatch(/\d{2}:\d{2}/);
    expect(formatter([])).toBe("");
  });

  it("heartOption confines the tooltip on touch only", () => {
    const touch = build(52, true).tooltip;
    expect(touch.confine).toBe(true);
    expect(touch.alwaysShowContent).toBe(true);
    const mouse = build(52).tooltip;
    expect(mouse.confine).toBeUndefined();
    expect(mouse.alwaysShowContent).toBeUndefined();
  });
});
