import { describe, expect, it } from "vitest";
import { CHART_PALETTES } from "@/lib/chart-theme";
import type { CountBar } from "@/lib/metrics/frequency";
import { countBarOption } from "./count-bar-option";

const palette = CHART_PALETTES.light;
const bars = (n: number): CountBar[] =>
  Array.from({ length: n }, (_, i) => ({ label: `L${i}`, title: `Title ${i}`, value: i + 1 }));

type Built = {
  series: { data: { value: number; itemStyle: { opacity: number } }[]; label: { show: boolean } }[];
  tooltip: { formatter: (p: unknown) => string; confine?: boolean; alwaysShowContent?: boolean };
};
const build = (b: CountBar[], touch = false) => countBarOption({ bars: b, palette, touch }) as unknown as Built;

describe("countBarOption", () => {
  it("countBarOption draws one bar per bucket", () => {
    const option = build(bars(5));
    expect(option.series[0].data).toHaveLength(5);
    expect(option.series[0].data.map((d) => d.value)).toEqual([1, 2, 3, 4, 5]);
  });

  it("countBarOption mutes a partial bucket", () => {
    const input = bars(3);
    input[2] = { ...input[2], muted: true };
    const opacity = build(input).series[0].data.map((d) => d.itemStyle.opacity);
    expect(opacity).toEqual([1, 1, 0.45]);
  });

  it("countBarOption shows value labels only up to 18 bars", () => {
    expect(build(bars(18)).series[0].label.show).toBe(true);
    expect(build(bars(19)).series[0].label.show).toBe(false);
  });

  it("countBarOption tooltip names the bucket, its note and the count", () => {
    const input = bars(3);
    input[1] = { ...input[1], note: "Partial month", value: 7 };
    const html = build(input).tooltip.formatter([{ dataIndex: 1 }]);
    expect(html).toContain("Title 1");
    expect(html).toContain("Partial month");
    expect(html).toContain("Workouts");
    expect(html).toContain("7");
  });

  it("countBarOption confines the tooltip on touch only", () => {
    expect(build(bars(3), true).tooltip.confine).toBe(true);
    expect(build(bars(3), true).tooltip.alwaysShowContent).toBe(true);
    expect(build(bars(3)).tooltip.confine).toBeUndefined();
    expect(build(bars(3)).tooltip.alwaysShowContent).toBeUndefined();
  });
});
