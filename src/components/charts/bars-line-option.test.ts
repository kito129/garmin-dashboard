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
});
