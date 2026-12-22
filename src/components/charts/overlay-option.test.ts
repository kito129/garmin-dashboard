import { describe, expect, it } from "vitest";
import { CHART_PALETTES } from "@/lib/chart-theme";
import { metricsFor, type MetricKey } from "@/lib/metrics/stream-metrics";
import { touchOptions } from "./chart-touch";
import { alignedRange, OVERLAY_INTERVALS, OVERLAY_TOP, overlayOption, overlayPlotHeight } from "./overlay-option";
import { PANEL_GAP, type Panel, stackedOption } from "./stream-panels";

const palette = CHART_PALETTES.light;
const metrics = metricsFor("running");
const byKey = (key: MetricKey) => metrics.find((m) => m.key === key)!;

function panelOf(key: MetricKey, values: number[]): Panel {
  const metric = byKey(key);
  return {
    metric,
    series: [{ name: "Run", color: metric.color(palette), xs: values.map((_, i) => i * 100), values }],
  };
}

const range = (lo: number, hi: number, n = 41) => Array.from({ length: n }, (_, i) => lo + ((hi - lo) * i) / (n - 1));
const hrPanel = panelOf("hr", range(120, 160));
const pacePanel = panelOf("pace", range(270, 390));
const powerPanel = panelOf("power", range(180, 300));
const cadencePanel = panelOf("cadence", range(160, 180));
const panels = [hrPanel, pacePanel, powerPanel, cadencePanel];

function build(overlay: MetricKey[], touch?: boolean) {
  return overlayOption({
    panels,
    overlay,
    palette,
    formatX: String,
    tooltip: () => "",
    plotHeight: 300,
    touch,
  });
}

type Axis = {
  position?: string;
  offset?: number;
  nameGap: number;
  name: string;
  min: number;
  max: number;
  interval: number;
  axisLabel: { color: string };
  axisLine: { lineStyle: { color: string } };
  nameTextStyle: { color: string };
  splitLine: { show: boolean };
};
const axesOf = (overlay: MetricKey[]) => build(overlay).yAxis as Axis[];
const intervals = (a: { min: number; max: number; interval: number }) => (a.max - a.min) / a.interval;

describe("overlayOption", () => {
  it("gives each metric its own y axis in its own color", () => {
    const axes = axesOf(["hr", "pace", "power"]);
    expect(axes).toHaveLength(3);
    expect(axes[0].position).not.toBe("right");
    expect(axes[1].position).toBe("right");
    expect(axes[2].position).toBe("right");
    expect(axes[2].offset).toBeGreaterThan(0);
    [hrPanel, pacePanel, powerPanel].forEach((panel, i) => {
      const color = panel.metric.color(palette);
      expect(axes[i].axisLabel.color).toBe(color);
      expect(axes[i].axisLine.lineStyle.color).toBe(color);
      expect(axes[i].nameTextStyle.color).toBe(color);
      expect(axes[i].name).toBe(panel.metric.label);
    });
  });

  it("gives every axis explicit min, max and interval, with the same number of intervals", () => {
    for (const axis of axesOf(["hr", "pace", "power"])) {
      expect(typeof axis.min).toBe("number");
      expect(typeof axis.max).toBe("number");
      expect(typeof axis.interval).toBe("number");
      expect(intervals(axis)).toBeCloseTo(OVERLAY_INTERVALS, 6);
    }
  });

  it("puts the names of the second and third axis on different rows, below the toolbar", () => {
    const axes = axesOf(["hr", "pace", "power"]);
    expect(axes[2].nameGap).toBeGreaterThan(axes[1].nameGap);
    // The toolbar buttons end near y = 28; a name is about 14 px tall and sits nameGap above the plot.
    for (const axis of axes) expect(OVERLAY_TOP - axis.nameGap - 14).toBeGreaterThanOrEqual(28);
  });

  it("hides x axis labels that would overlap", () => {
    expect((build(["hr"]).xAxis as { axisLabel: { hideOverlap: boolean } }).axisLabel.hideOverlap).toBe(true);
  });

  it("only the first axis draws grid lines", () => {
    const axes = axesOf(["hr", "pace", "power"]);
    expect(axes[0].splitLine.show).toBe(true);
    expect(axes[1].splitLine.show).toBe(false);
    expect(axes[2].splitLine.show).toBe(false);
  });

  it("each axis covers its data", () => {
    const axes = axesOf(["hr", "pace"]);
    expect(axes[0].min).toBeLessThanOrEqual(120);
    expect(axes[0].max).toBeGreaterThanOrEqual(160);
    // Pace is on a speed axis: the slowest pace is the lowest speed.
    expect(axes[1].min).toBeLessThanOrEqual(1000 / 390);
    expect(axes[1].max).toBeGreaterThanOrEqual(1000 / 270);
  });

  it("draws one line per metric on its own axis", () => {
    const option = build(["hr", "pace", "power"]);
    const series = option.series as { type: string; yAxisIndex: number; xAxisIndex: number }[];
    expect(series).toHaveLength(3);
    expect(series.map((s) => s.type)).toEqual(["line", "line", "line"]);
    expect(series.map((s) => s.yAxisIndex)).toEqual([0, 1, 2]);
    expect(series.map((s) => s.xAxisIndex)).toEqual([0, 0, 0]);
    // 16 of margin plus 56 for each of the two right-hand axes.
    expect(option.grid).toMatchObject({ left: 56, right: 16 + 56 * 2, top: OVERLAY_TOP, height: 300 });
    expect(Array.isArray(option.grid)).toBe(false);
    expect(Array.isArray(option.xAxis)).toBe(false);
  });

  it("draws at most three metrics, in the given order, and skips keys with no panel", () => {
    const four = build(["power", "hr", "cadence", "pace"]);
    const series = four.series as { name: string; yAxisIndex: number }[];
    expect(series).toHaveLength(3);
    expect((four.yAxis as Axis[]).map((a) => a.name)).toEqual([
      byKey("power").label,
      byKey("hr").label,
      byKey("cadence").label,
    ]);
    const skipped = build(["vo", "hr", "pace"]);
    expect((skipped.yAxis as Axis[]).map((a) => a.name)).toEqual([byKey("hr").label, byKey("pace").label]);
  });

  it("keeps touch settings", () => {
    const option = build(["hr", "pace"], true);
    const touch = touchOptions();
    expect(option.tooltip).toMatchObject(touch.tooltip);
    const inside = (option.dataZoom as Record<string, unknown>[])[0];
    expect(inside).toMatchObject(touch.dataZoomInside);
    const stacked = stackedOption({
      panels: [hrPanel],
      palette,
      formatX: String,
      tooltip: () => "",
      panelHeight: 180,
      touch: true,
    });
    expect(inside).toEqual((stacked.dataZoom as Record<string, unknown>[])[0]);
  });

  it("falls back to a plain axis when a series has no values", () => {
    const empty = panelOf("hr", []);
    const option = overlayOption({
      panels: [empty],
      overlay: ["hr"],
      palette,
      formatX: String,
      tooltip: () => "",
      plotHeight: 300,
    });
    expect((option.yAxis as Axis[])[0]).toMatchObject({ min: 0, max: 4, interval: 1 });
  });
});

describe("overlayPlotHeight", () => {
  it("keeps the overlay chart as tall as two panels", () => {
    for (const p of [135, 180]) {
      // The plot ends where a two-panel stacked chart ends.
      expect(OVERLAY_TOP + overlayPlotHeight(p) + (PANEL_GAP - 24)).toBe(2 * p);
    }
  });
});

describe("alignedRange", () => {
  it("covers the data in the asked number of intervals", () => {
    const r = alignedRange(120, 160, 4);
    expect(intervals(r)).toBeCloseTo(4, 6);
    expect(r.min).toBeLessThanOrEqual(120);
    expect(r.max).toBeGreaterThanOrEqual(160);
  });

  it("uses the pace steps for pace", () => {
    const r = alignedRange(270, 390, 4, true);
    expect([5, 10, 15, 20, 30, 60, 120, 300, 600]).toContain(r.interval);
    expect(intervals(r)).toBeCloseTo(4, 6);
    expect(r.min).toBeLessThanOrEqual(270);
    expect(r.max).toBeGreaterThanOrEqual(390);
  });

  it("gives a flat series a valid range around the value", () => {
    const r = alignedRange(150, 150, 4);
    expect(intervals(r)).toBeCloseTo(4, 6);
    expect(r.min).toBeLessThanOrEqual(150);
    expect(r.max).toBeGreaterThanOrEqual(150);
    expect(r.interval).toBeGreaterThan(0);
  });

  it("steps up when the first step leaves the top short", () => {
    // 3 to 13 in four intervals: the step is 2.5, which starts at 2.5 and reaches only 12.5, so it takes a larger one.
    const r = alignedRange(3, 13, 4);
    expect(r).toEqual({ min: 0, max: 20, interval: 5 });
  });

  it("keeps a whole-number step of at least 1 on a nearly flat series", () => {
    const r = alignedRange(10, 12, 4);
    expect(r.interval).toBeGreaterThanOrEqual(1);
    expect(Number.isInteger(r.interval)).toBe(true);
    expect(r.min).toBeLessThanOrEqual(10);
    expect(r.max).toBeGreaterThanOrEqual(12);
    expect(intervals(r)).toBeCloseTo(4, 6);
  });

  it("keeps a step of at least 1 on a flat series", () => {
    const r = alignedRange(150, 150, 4);
    expect(r.interval).toBeGreaterThanOrEqual(1);
    expect(r.min).toBeLessThanOrEqual(150);
    expect(r.max).toBeGreaterThanOrEqual(150);
  });
});

describe("overlayOption pace on a speed scale", () => {
  type PaceAxis = Axis & { inverse?: boolean; axisLabel: { color: string; formatter: (v: number) => string } };

  it("plots pace as speed on a plain, not inverted axis", () => {
    const option = build(["hr", "pace"]);
    const axis = (option.yAxis as PaceAxis[])[1];
    expect(axis.inverse).toBeFalsy();
    const data = (option.series as { data: [number, number][] }[])[1].data;
    expect(data[0][1]).toBeCloseTo(1000 / 270);
    expect(data.at(-1)![1]).toBeCloseTo(1000 / 390);
  });

  it("keeps four equal intervals on the speed axis, so the grid is shared", () => {
    const axis = (build(["hr", "pace"]).yAxis as PaceAxis[])[1];
    expect((axis.max - axis.min) / axis.interval).toBeCloseTo(OVERLAY_INTERVALS);
    expect(axis.min).toBeLessThanOrEqual(1000 / 390);
    expect(axis.max).toBeGreaterThanOrEqual(1000 / 270);
  });

  it("writes the ticks as min/km, from the speed of each tick", () => {
    const axis = (build(["pace"]).yAxis as PaceAxis[])[0];
    expect(axis.axisLabel.formatter(1000 / 330)).toBe("5:30");
    expect(axis.axisLabel.formatter(0)).toBe("");
  });
});

describe("overlayOption heart rate by zone", () => {
  const pieces = [
    { lt: 130, color: "#111111" },
    { gte: 130, color: "#222222" },
  ];
  const withPieces = (overlay: MetricKey[], hrPieces: typeof pieces | null | undefined) =>
    overlayOption({ panels, overlay, palette, formatX: String, tooltip: () => "", plotHeight: 300, hrPieces });

  it("colors the heart rate series by zone, at its place in the overlay", () => {
    expect(withPieces(["pace", "hr"], pieces).visualMap).toEqual([
      { type: "piecewise", show: false, seriesIndex: 1, dimension: 1, pieces },
    ]);
  });

  it("leaves the zoned series without a fixed line color, which would win over the visualMap", () => {
    const [pace, zoned] = withPieces(["pace", "hr"], pieces).series as {
      lineStyle: Record<string, unknown>;
      itemStyle: Record<string, unknown>;
    }[];
    expect(zoned.lineStyle).not.toHaveProperty("color");
    expect(zoned.itemStyle).not.toHaveProperty("color");
    expect(pace.lineStyle.color).toBe(pacePanel.metric.color(palette));
  });

  it("keeps the heart rate metric color on its axis", () => {
    const axis = (withPieces(["hr", "pace"], pieces).yAxis as Axis[])[0];
    const color = hrPanel.metric.color(palette);
    expect(axis.axisLine.lineStyle.color).toBe(color);
    expect(axis.nameTextStyle.color).toBe(color);
  });

  it("keeps the single color without zones, or when heart rate is not in the overlay", () => {
    expect(withPieces(["hr", "pace"], null).visualMap).toBeUndefined();
    expect(withPieces(["hr", "pace"], undefined).visualMap).toBeUndefined();
    expect(withPieces(["pace", "power"], pieces).visualMap).toBeUndefined();
  });
});
