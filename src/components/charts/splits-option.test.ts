import { describe, expect, it } from "vitest";
import { CHART_PALETTES } from "@/lib/chart-theme";
import type { Streams } from "@/lib/fit/parse";
import { computeSplits } from "@/lib/metrics/splits";
import { metricsFor } from "@/lib/metrics/stream-metrics";
import { MOBILE_BREAKPOINT } from "@/hooks/use-mobile";
import { type Panel, stackedOption, ACTIVITY_ZOOM_ID } from "./stream-panels";
import { splitsChartHeight, splitsOption } from "./splits-option";

const palette = CHART_PALETTES.light;

// 1 Hz samples at 4 m/s over 3.5 km, a steady climb of 0.5 m/s.
function run(): Streams {
  const t: number[] = [];
  const dist: number[] = [];
  const alt: number[] = [];
  for (let i = 0; i <= 875; i++) {
    t.push(i);
    dist.push(i * 4);
    alt.push(100 + i * 0.5);
  }
  return { t, dist, alt };
}

const streams = run();
const splits = computeSplits(streams, 1000);
const build = (over: Partial<Parameters<typeof splitsOption>[0]> = {}) =>
  splitsOption({ streams, splits, metric: "alt", palette, sport: "running", ...over });

const insideZoom = (option: ReturnType<typeof build>) => (option.dataZoom as Record<string, unknown>[])[0];

describe("splitsOption", () => {
  it("splitsOption and stackedOption share the zoom id so the charts connect", () => {
    const metric = metricsFor("running")[0];
    const panels: Panel[] = [{ metric, series: [{ name: "Run", color: "#000", xs: [0, 1], values: [300, 290] }] }];
    const stacked = stackedOption({ panels, palette, formatX: String, tooltip: () => "", panelHeight: 180 });
    expect(insideZoom(build()).id).toBe(ACTIVITY_ZOOM_ID);
    expect((stacked.dataZoom as Record<string, unknown>[])[0].id).toBe(ACTIVITY_ZOOM_ID);
  });

  it("splitsOption has one split boundary line per split after the first", () => {
    const [series] = build().series as { markLine: { data: { xAxis: number }[] } }[];
    expect(splits.length).toBeGreaterThan(2);
    expect(series.markLine.data).toHaveLength(splits.length - 1);
    expect(series.markLine.data.map((d) => d.xAxis)).toEqual(splits.slice(1).map((s) => s.startM / 1000));
  });

  it("splitsOption draws no zoom when it is not linked to the data chart", () => {
    expect(build({ zoom: false }).dataZoom).toBeUndefined();
  });

  it("splitsOption keeps the tooltip pinned on a touch screen only", () => {
    expect((build().tooltip as Record<string, unknown>).alwaysShowContent).toBeUndefined();
    const touch = build({ touch: true }).tooltip as Record<string, unknown>;
    expect(touch.alwaysShowContent).toBe(true);
    expect(touch.confine).toBe(true);
    expect(insideZoom(build({ touch: true })).moveOnMouseMove).toBe(false);
  });

  it("splitsOption sizes the plot from the chart height", () => {
    const grid = build({ height: 160 }).grid as { top: number; height: number };
    expect(grid.height).toBe(160 - grid.top - 28);
  });
});

describe("splitsChartHeight", () => {
  it("is taller on a desktop than on a phone", () => {
    expect(splitsChartHeight(MOBILE_BREAKPOINT)).toBe(160);
    expect(splitsChartHeight(MOBILE_BREAKPOINT - 1)).toBe(136);
  });
});
