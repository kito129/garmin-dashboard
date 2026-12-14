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

describe("stackedOption", () => {
  it("stacks the panels by the given height, keeping 36px of each for the title and axis", () => {
    const grid = grids(180);
    expect(grid[0]).toMatchObject({ top: 24, height: 180 - 36 });
    expect(grid[1]).toMatchObject({ top: 24 + 180, height: 180 - 36 });
  });
});
