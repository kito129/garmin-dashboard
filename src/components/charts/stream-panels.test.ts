import { describe, expect, it } from "vitest";
import { CHART_PALETTES } from "@/lib/chart-theme";
import { metricsFor } from "@/lib/metrics/stream-metrics";
import { orderPanels, type Panel, stackedOption, zoomOptions } from "./stream-panels";

const palette = CHART_PALETTES.light;
const metric = metricsFor("running")[0];
const panel: Panel = { metric, series: [{ name: "Run", color: "#000", xs: [0, 1000], values: [300, 290] }] };

function grids(panelHeight: number) {
  const option = stackedOption({
    panels: [panel, panel],
    palette,
    formatX: String,
    tooltip: () => "",
    panelHeight,
  });
  return option.grid as { top: number; height: number }[];
}

function build(touch?: boolean) {
  const option = stackedOption({
    panels: [panel],
    palette,
    formatX: String,
    tooltip: () => "",
    panelHeight: 180,
    touch,
  });
  return {
    tooltip: option.tooltip as Record<string, unknown>,
    inside: (option.dataZoom as Record<string, unknown>[])[0],
  };
}

const hr = metricsFor("running").find((m) => m.key === "hr")!;
const hrValues = Array.from({ length: 41 }, (_, i) => 120 + i); // 120..160 bpm: major lines every 20
const hrPanel: Panel = {
  metric: hr,
  series: [{ name: "Run", color: "#000", xs: hrValues.map((_, i) => i * 100), values: hrValues }],
};

function yAxes(panels: Panel[]) {
  const option = stackedOption({ panels, palette, formatX: String, tooltip: () => "", panelHeight: 180 });
  return option.yAxis as Record<string, unknown>[];
}

describe("stackedOption", () => {
  it("stacks the panels by the given height, keeping 36px of each for the title and axis", () => {
    const grid = grids(180);
    expect(grid[0]).toMatchObject({ top: 24, height: 180 - 36 });
    expect(grid[1]).toMatchObject({ top: 24 + 180, height: 180 - 36 });
  });

  it("keeps the tooltip and the pan of a mouse unless it is asked for touch", () => {
    const { tooltip, inside } = build();
    expect(tooltip.alwaysShowContent).toBeUndefined();
    expect(inside.moveOnMouseMove).toBeUndefined();
  });

  it("pins the tooltip and leaves one finger to the crosshair on touch", () => {
    const { tooltip, inside } = build(true);
    expect(tooltip).toMatchObject({ confine: true, alwaysShowContent: true, trigger: "axis" });
    expect(inside).toMatchObject({ type: "inside", moveOnMouseMove: false, preventDefaultMouseMove: false });
  });

  it("draws thin lines every 5 bpm on a heart rate panel", () => {
    const [axis] = yAxes([hrPanel]);
    expect(axis.minorTick).toMatchObject({ show: true, splitNumber: 4 });
    expect(axis.minorSplitLine).toMatchObject({ show: true });
  });

  it("leaves a panel without thin lines when the metric has none", () => {
    const power = metricsFor("running").find((m) => m.key === "power")!;
    const [axis] = yAxes([{ metric: power, series: hrPanel.series }]);
    expect(axis.minorTick).toBeUndefined();
    expect(axis.minorSplitLine).toBeUndefined();
  });

  describe("visible metrics", () => {
    const pick = (key: string): Panel => ({
      metric: metricsFor("running").find((m) => m.key === key)!,
      series: hrPanel.series,
    });
    const three = [pick("hr"), pick("pace"), pick("cadence")];
    const build = (visible?: Parameters<typeof orderPanels>[1]) =>
      stackedOption({ panels: three, palette, formatX: String, tooltip: () => "", panelHeight: 180, visible });

    it("leaves out hidden metrics and follows the saved order", () => {
      const option = build(["hr", "pace"]);
      expect(option.grid).toHaveLength(2);
      expect((option.yAxis as { name: string }[])[0].name).toBe("Heart rate");
      expect(option.series).toHaveLength(2);
    });

    it("puts the metrics in the saved order, each panel on its own grid offset", () => {
      const option = build(["pace", "hr"]);
      const names = (option.yAxis as { name: string }[]).map((a) => a.name);
      expect(names).toEqual(["Pace", "Heart rate"]);
      const grid = option.grid as { top: number }[];
      expect(grid.map((g) => g.top)).toEqual([24, 24 + 180]);
    });

    it("keeps every panel in its own order when there is no list", () => {
      expect(orderPanels(three)).toEqual(three);
      expect(build().grid).toHaveLength(3);
    });

    it("ignores a key that no panel has", () => {
      expect(orderPanels(three, ["hr", "power", "pace"]).map((p) => p.metric.key)).toEqual(["hr", "pace"]);
    });
  });
});

describe("stackedOption pace on a speed scale", () => {
  const pace = metricsFor("running").find((m) => m.key === "pace")!;
  const paces = Array.from({ length: 121 }, (_, i) => 240 + i); // 4:00 to 6:00 /km
  const pacePanel: Panel = {
    metric: pace,
    series: [{ name: "Run", color: "#000", xs: paces.map((_, i) => i * 100), values: paces }],
  };
  const build = (paceAsSpeed?: boolean) =>
    stackedOption({
      panels: [pacePanel, hrPanel],
      palette,
      formatX: String,
      tooltip: () => "",
      panelHeight: 180,
      paceAsSpeed,
    });
  const axisOf = (option: ReturnType<typeof build>, i: number) => (option.yAxis as Record<string, any>[])[i]; // eslint-disable-line @typescript-eslint/no-explicit-any

  it("plots the line as speed and does not invert the axis, so faster is higher", () => {
    const option = build(true);
    const data = (option.series as { data: [number, number][] }[])[0].data;
    expect(data[0][1]).toBeCloseTo(1000 / 240);
    expect(data[120][1]).toBeCloseTo(1000 / 360);
    expect(axisOf(option, 0).inverse).toBeFalsy();
  });

  it("labels round min/km values at their speeds", () => {
    const axis = axisOf(build(true), 0);
    expect(axis.axisLabel.customValues.length).toBeGreaterThan(2);
    expect(axis.axisLabel.formatter(1000 / 330)).toBe("5:30");
    expect(axis.min).toBeLessThanOrEqual(1000 / 360);
    expect(axis.max).toBeGreaterThanOrEqual(1000 / 240);
  });

  it("draws its grid lines at the round paces, since the axis ticks are not evenly spaced", () => {
    const option = build(true);
    const axis = axisOf(option, 0);
    expect(axis.splitLine.show).toBe(false);
    const lines = (option.series as { markLine?: { data: { yAxis: number }[] } }[])[0].markLine!.data;
    for (const tick of axis.axisLabel.customValues) expect(lines.map((l) => l.yAxis)).toContain(tick);
  });

  it("leaves pace in seconds per kilometre, inverted, unless it is asked for the speed scale", () => {
    const option = build();
    const data = (option.series as { data: [number, number][] }[])[0].data;
    expect(data[0][1]).toBe(240);
    expect(axisOf(option, 0).inverse).toBe(true);
    expect((option.series as { markLine?: unknown }[])[0].markLine).toBeUndefined();
  });

  it("leaves the other metrics as they are on the speed scale", () => {
    const option = build(true);
    expect(axisOf(option, 1).name).toBe("Heart rate");
    expect((option.series as { markLine?: unknown }[])[1].markLine).toBeUndefined();
    expect((option.series as { data: [number, number][] }[])[1].data[0][1]).toBe(120);
  });
});

describe("stackedOption heart rate by zone", () => {
  const pieces = [
    { lt: 130, color: "#111111" },
    { gte: 130, color: "#222222" },
  ];
  const visualMaps = (hrPieces: typeof pieces | null | undefined, panels: Panel[] = [panel, hrPanel]) =>
    stackedOption({ panels, palette, formatX: String, tooltip: () => "", panelHeight: 180, hrPieces }).visualMap;

  it("colors the heart rate series by zone, whichever panel it is in", () => {
    expect(visualMaps(pieces)).toEqual([{ type: "piecewise", show: false, seriesIndex: 1, dimension: 1, pieces }]);
    expect(visualMaps(pieces, [hrPanel, panel])).toEqual([
      { type: "piecewise", show: false, seriesIndex: 0, dimension: 1, pieces },
    ]);
  });

  it("leaves the zoned series without a fixed line color, which would win over the visualMap", () => {
    const option = stackedOption({
      panels: [panel, hrPanel],
      palette,
      formatX: String,
      tooltip: () => "",
      panelHeight: 180,
      hrPieces: pieces,
    });
    const [other, zoned] = option.series as {
      lineStyle: Record<string, unknown>;
      itemStyle: Record<string, unknown>;
    }[];
    expect(zoned.lineStyle).not.toHaveProperty("color");
    expect(zoned.itemStyle).not.toHaveProperty("color");
    expect(zoned.lineStyle.width).toBe(2);
    expect(other.lineStyle.color).toBe("#000");
  });

  it("keeps the single color without zones, or when heart rate is not a panel", () => {
    expect(visualMaps(null)).toBeUndefined();
    expect(visualMaps(undefined)).toBeUndefined();
    expect(visualMaps(pieces, [panel])).toBeUndefined();
  });
});

describe("zoomOptions", () => {
  it("shades the slider's selection with the muted color of the palette, translucent", () => {
    const slider = zoomOptions({ xAxisIndex: [0], palette, formatX: String }).find((z) => z.type === "slider") as {
      fillerColor: string;
    };
    // An 8-digit hex: the palette color with an alpha byte.
    expect(slider.fillerColor).toMatch(new RegExp(`^${palette.muted}[0-9a-f]{2}$`, "i"));
  });
});
