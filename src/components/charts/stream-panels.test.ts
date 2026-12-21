import { describe, expect, it } from "vitest";
import { CHART_PALETTES } from "@/lib/chart-theme";
import { metricsFor } from "@/lib/metrics/stream-metrics";
import { orderPanels, type Panel, stackedOption } from "./stream-panels";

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
