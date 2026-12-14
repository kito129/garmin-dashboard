import { describe, expect, it } from "vitest";
import { CHART_PALETTES } from "@/lib/chart-theme";
import { metricsFor } from "@/lib/metrics/stream-metrics";
import { type Panel, stackedOption } from "./stream-panels";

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
});
