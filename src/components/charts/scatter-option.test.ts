import { describe, expect, it } from "vitest";
import { CHART_PALETTES } from "@/lib/chart-theme";
import type { RunFieldKey, ScatterData } from "@/lib/contract/analysis";
import { scatterColors, scatterOption } from "./scatter-option";

const palette = CHART_PALETTES.light;
const fit = { slope: 2, intercept: 1, r2: 0.5 };

function data(x: RunFieldKey, fields: RunFieldKey[], withFit = true): ScatterData {
  return {
    x,
    series: fields.map((field) => ({
      field,
      points: [
        [10, 100, 1],
        [30, 140, 2],
        [20, 120, 3],
      ],
      fit: withFit ? fit : null,
      trend: x === "day" ? [[10, 100]] : null,
    })),
    runs: {
      1: { date: "2026-01-01", name: "A" },
      2: { date: "2026-01-02", name: null },
      3: { date: "2026-01-03", name: "C" },
    },
  };
}

const build = (d: ScatterData, touch = false) =>
  scatterOption({
    touch,
    data: d,
    colors: scatterColors(
      d.series.map((s) => s.field),
      palette,
    ),
    palette,
    format: (_k, v) => String(v),
  });

type Series = { type: string; name?: string; data: unknown[]; yAxisIndex?: number };
const lines = (d: ScatterData) => (build(d).series as Series[]).filter((s) => s.type === "line");

describe("scatterOption", () => {
  it("uses a time axis for day, with values in milliseconds", () => {
    const option = build(data("day", ["avgHr"]));
    expect((option.xAxis as { type: string }).type).toBe("time");
    const scatter = (option.series as Series[]).find((s) => s.type === "scatter")!;
    expect((scatter.data[0] as number[])[0]).toBe(10 * 86_400_000);
  });

  it("uses a value axis for other x fields", () => {
    expect((build(data("distanceM", ["avgHr"])).xAxis as { type: string }).type).toBe("value");
  });

  it("draws a 2-point fit across the x extent, and none without a fit", () => {
    const withFit = lines(data("distanceM", ["avgHr"]));
    expect(withFit).toHaveLength(1);
    expect(withFit[0].data).toEqual([
      [10, 21],
      [30, 61],
    ]);
    expect(lines(data("distanceM", ["avgHr"], false))).toHaveLength(0);
  });

  it("adds the trend line when present", () => {
    expect(lines(data("day", ["avgHr"]))).toHaveLength(2);
  });

  it("gives a second field of another kind its own right axis", () => {
    const option = build(data("day", ["paceS", "distanceM"]));
    expect((option.yAxis as unknown[]).length).toBe(2);
    const scatter = (option.series as Series[]).filter((s) => s.type === "scatter");
    expect(scatter.map((s) => s.yAxisIndex)).toEqual([0, 1]);
  });

  it("shares the axis for fields of the same kind", () => {
    expect((build(data("day", ["avgHr", "maxHr"])).yAxis as unknown[]).length).toBe(1);
  });

  it("gives fields of the same kind but another unit their own axis", () => {
    expect((build(data("day", ["steps", "ef"])).yAxis as unknown[]).length).toBe(2);
  });

  it("gives two different unitless fields their own axes", () => {
    expect((build(data("day", ["ef", "trainingLoad"])).yAxis as unknown[]).length).toBe(2);
  });
});

describe("scatter legend", () => {
  type Legend = { data: string[] };

  it("lists only the point series, by field label", () => {
    const legend = build(data("day", ["avgHr", "maxHr"], false)).legend as Legend;
    expect(legend.data).toEqual(["Avg HR", "Max HR"]);
  });

  it("marks a series on the right axis", () => {
    const option = build(data("day", ["paceS", "distanceM"], false));
    expect((option.legend as Legend).data).toEqual(["Avg pace", "Distance (right)"]);
    const names = (option.series as Series[]).filter((s) => s.type === "scatter").map((s) => s.name);
    expect(names).toEqual(["Avg pace", "Distance (right)"]);
  });
});

describe("scatter R²", () => {
  type Legend = { data: string[] };
  const withR2 = (r2: number): ScatterData => {
    const d = data("distanceM", ["avgHr"]);
    d.series[0].fit = { slope: 2, intercept: 1, r2 };
    return d;
  };

  it("adds the R² of the fit to the legend name, after the axis note", () => {
    expect((build(withR2(0.4237)).legend as Legend).data).toEqual(["Avg HR · R² 0.42"]);
    const two = data("day", ["paceS", "distanceM"]);
    two.series[1].fit = { slope: 2, intercept: 1, r2: 0.4237 };
    expect((build(two).legend as Legend).data).toEqual(["Avg pace · R² 0.50", "Distance (right) · R² 0.42"]);
  });

  it("adds nothing without a fit", () => {
    expect((build(data("distanceM", ["avgHr"], false)).legend as Legend).data).toEqual(["Avg HR"]);
  });

  it("labels the end of the fit line", () => {
    const fitLine = lines(withR2(0.4237))[0] as unknown as { endLabel: { formatter: string } };
    expect(fitLine.endLabel.formatter).toBe("R² 0.42");
  });

  // The R² label starts at the plot's right edge, where the right axis puts its labels.
  it("moves a right axis out by the room the R² labels take on a one-axis chart", () => {
    type Layout = { grid: { right: number }; yAxis: { offset?: number }[] };
    const gutter = (build(data("day", ["avgHr"])) as unknown as Layout).grid.right;
    const twoAxes = build(data("day", ["paceS", "avgHr"])) as unknown as Layout;
    expect(twoAxes.yAxis[1].offset).toBe(gutter);
    expect(twoAxes.grid.right).toBeLessThan(gutter);
    const noFit = build(data("day", ["paceS", "avgHr"], false)) as unknown as Layout;
    expect(noFit.yAxis[1].offset ?? 0).toBe(0);
  });
});

describe("scatterColors", () => {
  it("colors hr red and pace blue, else the series colors", () => {
    expect(scatterColors(["avgHr"], palette)).toEqual([palette.metric.hr]);
    expect(scatterColors(["paceS", "avgHr"], palette)).toEqual([palette.metric.speed, palette.metric.hr]);
    expect(scatterColors(["distanceM", "avgHr"], palette)).toEqual([palette.series[0], palette.metric.hr]);
  });

  it("falls back to series[1] when the second matches the first", () => {
    expect(scatterColors(["avgHr", "maxHr"], palette)).toEqual([palette.metric.hr, palette.series[1]]);
    // pace and series[0] share a hue, so a pace second field falls back too
    expect(scatterColors(["distanceM", "paceS"], palette)).toEqual([palette.series[0], palette.series[1]]);
    expect(scatterColors(["distanceM", "steps"], palette)).toEqual([palette.series[0], palette.series[1]]);
  });
});

describe("scatter axes and touch", () => {
  type Axis = {
    name?: string;
    nameTextStyle?: { color: string };
    axisLine: { show: boolean; lineStyle?: { color: string } };
    axisTick: { show: boolean; lineStyle?: { color: string } };
    axisLabel: { color: string };
  };
  const axes = (d: ScatterData) => build(d).yAxis as unknown as Axis[];

  it("scatterOption colors both y axes like their series when a second field is on the right axis", () => {
    const colors = scatterColors(["paceS", "distanceM"], palette);
    const [left, right] = axes(data("day", ["paceS", "distanceM"]));
    for (const [axis, color, name] of [
      [left, colors[0], "Avg pace"],
      [right, colors[1], "Distance"],
    ] as const) {
      expect(axis.name).toBe(name);
      expect(axis.axisLabel.color).toBe(color);
      expect(axis.axisLine.show).toBe(true);
      expect(axis.axisLine.lineStyle?.color).toBe(color);
      expect(axis.axisTick.show).toBe(true);
      expect(axis.axisTick.lineStyle?.color).toBe(color);
      expect(axis.nameTextStyle?.color).toBe(color);
    }
  });

  it("scatterOption makes room for the axis names only with a second field", () => {
    const top = (d: ScatterData) => (build(d).grid as { top: number }).top;
    expect(top(data("day", ["paceS", "distanceM"]))).toBe(56);
    expect(top(data("day", ["avgHr", "maxHr"]))).toBe(36);
  });

  it("scatterOption keeps one y axis neutral", () => {
    const [axis] = axes(data("day", ["avgHr", "maxHr"]));
    expect(axis.name).toBeUndefined();
    expect(axis.nameTextStyle).toBeUndefined();
    expect(axis.axisLabel.color).toBe(palette.muted);
    expect(axis.axisLine.show).toBe(false);
  });

  it("scatterOption confines the tooltip on touch only", () => {
    const tip = (touch: boolean) =>
      build(data("day", ["avgHr"]), touch).tooltip as unknown as { confine?: boolean; alwaysShowContent?: boolean };
    expect(tip(true).confine).toBe(true);
    expect(tip(true).alwaysShowContent).toBe(true);
    expect(tip(false).confine).toBeUndefined();
    expect(tip(false).alwaysShowContent).toBeUndefined();
  });
});
