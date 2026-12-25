import { describe, expect, it } from "vitest";
import { CHART_PALETTES } from "@/lib/chart-theme";
import { dailyOption, type Band, type DailySeries } from "./daily-option";

const palette = CHART_PALETTES.light;
const dates = ["2026-12-01", "2026-12-02", "2026-12-03"];
const steps: DailySeries = { name: "Steps", values: [7000, null, 9000], color: palette.metric.hr };
const floors: DailySeries = { name: "Floors", values: [10, 12, 14], color: palette.muted };
const base = { palette, dates, series: [steps, floors], format: (v: number) => `${v} u` };

type Built = {
  series: {
    type: string;
    name: string;
    markLine?: { data: { yAxis: number }[] };
    lineStyle: { color: string };
    itemStyle: { borderWidth: number; borderRadius: number | number[] };
  }[];
  legend?: { selectedMode: boolean };
  tooltip: { formatter: (p: unknown) => string; confine?: boolean; alwaysShowContent?: boolean };
};
const build = (extra: Partial<Parameters<typeof dailyOption>[0]> = {}) =>
  dailyOption({ ...base, ...extra }) as unknown as Built;

const manyDates = (n: number) =>
  Array.from({ length: n }, (_, i) => `2026-01-${String((i % 28) + 1).padStart(2, "0")}`);
const stacked = (n: number): Parameters<typeof dailyOption>[0] => ({
  ...base,
  dates: manyDates(n),
  series: [
    { name: "Deep", values: Array(n).fill(1), color: palette.muted, type: "bar", stack: "sleep" },
    { name: "Light", values: Array(n).fill(2), color: palette.metric.hr, type: "bar", stack: "sleep" },
  ],
});

describe("dailyOption", () => {
  it("dailyOption draws the goal line and keeps the series colors", () => {
    const option = build({ goal: { value: 8000, label: "Goal" } });
    expect(option.series).toHaveLength(2);
    expect(option.series[0].markLine!.data[0].yAxis).toBe(8000);
    expect(option.series[1].markLine).toBeUndefined();
    expect(option.series.map((s) => s.lineStyle.color)).toEqual([steps.color, floors.color]);
  });

  it("dailyOption puts the goal line on the first series, after the band series", () => {
    const band: Band = { name: "Baseline", low: [1, 2, 3], high: [4, 5, 6], color: palette.muted };
    const option = build({ band, goal: { value: 8000, label: "Goal" } });
    expect(option.series).toHaveLength(4);
    expect(option.series.map((s) => s.markLine !== undefined)).toEqual([false, false, true, false]);
  });

  it("dailyOption shows a legend for two or more series and not for one", () => {
    expect(build().legend).toBeDefined();
    expect(build({ series: [steps] }).legend).toBeUndefined();
    expect(build().legend!.selectedMode).toBe(true);
    expect(build({ staticLegend: true }).legend!.selectedMode).toBe(false);
  });

  it("dailyOption stacks bars with a gap border only up to 60 dates", () => {
    const thirty = build(stacked(30)).series;
    const ninety = build(stacked(90)).series;
    expect(thirty.map((s) => s.itemStyle.borderWidth)).toEqual([1, 1]);
    expect(ninety.map((s) => s.itemStyle.borderWidth)).toEqual([0, 0]);
    // Only the top of the stack has a rounded end.
    expect(thirty[0].itemStyle.borderRadius).toBe(0);
    expect(thirty[1].itemStyle.borderRadius).toEqual([4, 4, 0, 0]);
  });

  it("dailyOption tooltip names the day, lists each series and says No data for an empty day", () => {
    const option = build({ series: [{ name: "Steps", values: [7000, null, 9000], color: steps.color }] });
    const html = option.tooltip.formatter([{ dataIndex: 0 }]);
    expect(html).toContain("Tue 1 Dec 2026");
    expect(html).toContain("Steps");
    expect(html).toContain("7000 u");
    expect(option.tooltip.formatter([{ dataIndex: 1 }])).toContain("No data");
    expect(option.tooltip.formatter([])).toBe("");
  });

  it("dailyOption confines the tooltip on touch only", () => {
    const touch = build({ touch: true }).tooltip;
    expect(touch.confine).toBe(true);
    expect(touch.alwaysShowContent).toBe(true);
    const mouse = build().tooltip;
    expect(mouse.confine).toBeUndefined();
    expect(mouse.alwaysShowContent).toBeUndefined();
  });
});
