import { describe, expect, it } from "vitest";
import { CHART_PALETTES } from "@/lib/chart-theme";
import { EFFORTS, type EffortSeries, type EffortWindow } from "@/lib/metrics/best-efforts";
import { bestEffortOption } from "./best-effort-option";

const palette = CHART_PALETTES.light;
const effort = EFFORTS[1];
const range: EffortWindow = { from: "2026-01-01", to: "2026-12-31" };
const series: EffortSeries = {
  dots: [
    { id: 1, startLocal: "2026-03-03 07:00:00", seconds: 1500 },
    { id: 2, startLocal: "2026-06-10 07:00:00", seconds: 1440 },
  ],
  best: { id: 2, startLocal: "2026-06-10 07:00:00", seconds: 1440 },
  carryIn: 1560,
  record: [
    { at: "2026-01-01 00:00:00", seconds: 1560 },
    { at: "2026-03-03 07:00:00", seconds: 1500 },
    { at: "2026-06-10 07:00:00", seconds: 1440 },
  ],
  axis: { min: 1400, max: 1600, interval: 100 },
};

type Built = {
  series: { type: string; data: unknown[] }[];
  tooltip: { formatter: (p: unknown) => string; confine?: boolean; alwaysShowContent?: boolean };
};
const build = (touch?: boolean) =>
  bestEffortOption({ effort, series, window: range, palette, touch }) as unknown as Built;

describe("bestEffortOption", () => {
  it("bestEffortOption draws one scatter and one line series per distance", () => {
    const option = build();
    expect(option.series.map((s) => s.type)).toEqual(["scatter", "line"]);
    expect(option.series[0].data).toHaveLength(2);
    expect(option.series[1].data).toHaveLength(3);
  });

  it("bestEffortOption shows the date, the distance and the time in the tooltip", () => {
    const { formatter } = build().tooltip;
    const text = formatter({ dataIndex: 0, seriesIndex: 0 });
    expect(text).toContain("3 Mar 2026");
    expect(text).toContain(effort.label);
    expect(text).toContain("25:00");
    expect(text).toContain("5:00 /km");
    expect(formatter({ dataIndex: 0, seriesIndex: 1 })).toBe("");
  });

  it("bestEffortOption keeps the tooltip pinned inside the chart on a touch screen only", () => {
    const mouse = build().tooltip;
    expect(mouse.confine).toBeUndefined();
    expect(mouse.alwaysShowContent).toBeUndefined();
    expect(build(true).tooltip).toMatchObject({ alwaysShowContent: true, confine: true });
  });
});
