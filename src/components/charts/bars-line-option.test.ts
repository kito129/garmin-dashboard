import { describe, expect, it } from "vitest";
import { CHART_PALETTES } from "@/lib/chart-theme";
import { barsLineOption } from "./bars-line-option";

const palette = CHART_PALETTES.light;
const base = {
  labels: ["Oct", "Nov", "Dec"],
  bars: { name: "Km", values: [100, 80, 40], color: palette.sport.running, muted: [false, false, true] },
  format: (v: number) => `${v} km`,
  palette,
};

type Series = { type: string; name: string; yAxisIndex?: number; data: unknown[]; lineStyle?: { type?: string } };

describe("barsLineOption", () => {
  it("has one y axis when no line uses the second", () => {
    const option = barsLineOption({
      ...base,
      lines: [{ name: "Trend", values: [null, 90, 85], color: palette.training.fitness }],
    });
    expect((option.yAxis as unknown[]).length).toBe(1);
    expect((option.series as Series[]).every((s) => (s.yAxisIndex ?? 0) === 0)).toBe(true);
  });

  it("colors each bar from `colors`, over `color` and `muted`", () => {
    const colors = ["red", "green", "blue"];
    const option = barsLineOption({ ...base, bars: { ...base.bars, colors } });
    const bars = (option.series as { type: string; data: { itemStyle: { color: string } }[] }[]).find(
      (s) => s.type === "bar",
    )!;
    expect(bars.data.map((d) => d.itemStyle.color)).toEqual(colors);
  });

  it("starts the y axis at 0, or lets it span negative values when signed", () => {
    const min = (o: ReturnType<typeof barsLineOption>) => (o.yAxis as { min?: number }[])[0].min;
    expect(min(barsLineOption(base))).toBe(0);
    expect(min(barsLineOption({ ...base, signed: true }))).toBeUndefined();
  });

  it("has one y axis without lines", () => {
    expect((barsLineOption(base).yAxis as unknown[]).length).toBe(1);
  });

  it("adds a second y axis for a line on axis 1", () => {
    const option = barsLineOption({
      ...base,
      lines: [{ name: "Total", values: [100, 180, 220], color: palette.series[1], axis: 1 }],
    });
    expect((option.yAxis as unknown[]).length).toBe(2);
    const line = (option.series as Series[]).find((s) => s.name === "Total")!;
    expect(line.yAxisIndex).toBe(1);
  });

  it("mutes the flagged bars and dashes a dashed line", () => {
    const option = barsLineOption({
      ...base,
      lines: [{ name: "Trend", values: [null, 90, 85], color: palette.training.fitness, dashed: true }],
    });
    const [bar, line] = option.series as Series[];
    const barData = bar.data as { itemStyle: { color: string } }[];
    expect(barData.map((d) => d.itemStyle.color)).toEqual([
      palette.sport.running,
      palette.sport.running,
      palette.muted,
    ]);
    expect(line.lineStyle?.type).toBe("dashed");
  });

  it("heads the tooltip with the title when given, else the label", () => {
    type Tip = { formatter: (params: unknown) => string };
    const tip = (o: ReturnType<typeof barsLineOption>) => (o.tooltip as unknown as Tip).formatter([{ dataIndex: 1 }]);
    const titles = ["October 2025", "November 2025", "December 2025"];
    expect(tip(barsLineOption({ ...base, titles }))).toContain("November 2025");
    expect(tip(barsLineOption(base))).toContain("Nov");
    expect(tip(barsLineOption(base))).not.toContain("November");
  });

  type Axis = {
    name?: string;
    nameTextStyle?: { color: string };
    axisLine: { show: boolean; lineStyle?: { color: string } };
    axisTick: { show: boolean; lineStyle?: { color: string } };
    axisLabel: { color: string };
  };
  const axes = (o: ReturnType<typeof barsLineOption>) => o.yAxis as unknown as Axis[];

  it("barsLineOption colors each y axis like its series", () => {
    const barColor = palette.series[0];
    const lineColor = palette.series[1];
    const option = barsLineOption({
      ...base,
      bars: { ...base.bars, color: barColor },
      lines: [{ name: "Total", values: [100, 180, 220], color: lineColor, axis: 1 }],
    });
    const [left, right] = axes(option);
    for (const [axis, color, name] of [
      [left, barColor, "Km"],
      [right, lineColor, "Total"],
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

  it("barsLineOption colors the right axis like the first line on axis 1", () => {
    const [first, second] = [palette.series[1], palette.series[2]];
    const option = barsLineOption({
      ...base,
      lines: [
        { name: "Total", values: [100, 180, 220], color: first, axis: 1 },
        { name: "Other", values: [1, 2, 3], color: second, axis: 1 },
      ],
    });
    const right = axes(option)[1];
    expect(right.name).toBe("Total");
    expect(right.axisLabel.color).toBe(first);
    expect(right.axisLine.lineStyle?.color).toBe(first);
  });

  it("barsLineOption leaves a single y axis neutral", () => {
    const option = barsLineOption({
      ...base,
      lines: [{ name: "Trend", values: [null, 90, 85], color: palette.training.fitness }],
    });
    const [axis] = axes(option);
    expect(axes(option)).toHaveLength(1);
    expect(axis.name).toBeUndefined();
    expect(axis.nameTextStyle).toBeUndefined();
    expect(axis.axisLabel.color).toBe(palette.muted);
    expect(axis.axisLine.show).toBe(false);
  });

  it("barsLineOption keeps room above the plot for the axis names only when there are two", () => {
    const top = (o: ReturnType<typeof barsLineOption>) => (o.grid as { top: number }).top;
    const two = barsLineOption({
      ...base,
      lines: [{ name: "Total", values: [1, 2, 3], color: palette.series[1], axis: 1 }],
    });
    expect(top(barsLineOption(base))).toBe(16);
    expect(top(two)).toBeGreaterThan(top(barsLineOption(base)));
  });

  it("barsLineOption confines the tooltip on touch only", () => {
    const tip = (touch: boolean) =>
      barsLineOption({ ...base, touch }).tooltip as unknown as { confine?: boolean; alwaysShowContent?: boolean };
    expect(tip(true).confine).toBe(true);
    expect(tip(true).alwaysShowContent).toBe(true);
    expect(tip(false).confine).toBeUndefined();
    expect(tip(false).alwaysShowContent).toBeUndefined();
  });
});
