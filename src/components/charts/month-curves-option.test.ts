import { describe, expect, it } from "vitest";
import { CHART_PALETTES } from "@/lib/chart-theme";
import { monthCurvesOption } from "./month-curves-option";

const palette = CHART_PALETTES.light;
const curve = (month: string, km: number) => ({ month, km: Array.from({ length: 31 }, (_, d) => (d + 1) * km) });
const curves = [curve("2026-10-01", 1), curve("2026-11-01", 2), curve("2026-12-01", 3)];
const average = Array.from({ length: 31 }, (_, d) => (d + 1) * 2);

type Series = { name: string; z: number; lineStyle: { color: string; type?: string; width: number } };

// How far a "#rrggbb" color sits on the way from `muted` to `series[0]`, read on the blue channel.
const towardCurrent = (color: string) => {
  const blue = (c: string) => parseInt(c.slice(5, 7), 16);
  return (blue(color) - blue(palette.muted)) / (blue(palette.series[0]) - blue(palette.muted));
};

describe("monthCurvesOption", () => {
  const series = monthCurvesOption({ curves, average, palette }).series as Series[];

  it("draws one line per month plus the average", () => {
    expect(series).toHaveLength(curves.length + 1);
  });

  it("colors the current month series[0] and the oldest muted", () => {
    expect(series[2].lineStyle.color).toBe(palette.series[0]);
    expect(series[0].lineStyle.color).toBe(palette.muted);
  });

  it("keeps a year of past months at most halfway to the current month's color", () => {
    const months = ["2025-12-01", ...Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}-01`)];
    const year = months.map((month) => curve(month, 1));
    const all = monthCurvesOption({ curves: year, average, palette }).series as Series[];
    expect(towardCurrent(all[11].lineStyle.color)).toBeLessThanOrEqual(0.5);
    expect(all[12].lineStyle.color).toBe(palette.series[0]);
  });

  it("draws the current month above the average and thicker than the past months", () => {
    expect(series[2].z).toBeGreaterThan(series[3].z);
    expect(series[2].lineStyle.width).toBeGreaterThan(series[1].lineStyle.width);
  });

  it("draws the average thick, dashed and in the fitness color", () => {
    const avg = series[3];
    expect(avg.lineStyle.type).toBe("dashed");
    expect(avg.lineStyle.color).toBe(palette.training.fitness);
    expect(avg.lineStyle.width).toBeGreaterThan(series[2].lineStyle.width);
  });
});

describe("monthCurvesOption touch", () => {
  it("monthCurvesOption confines the tooltip on touch only", () => {
    const tip = (touch: boolean) =>
      monthCurvesOption({ curves, average, palette, touch }).tooltip as unknown as {
        confine?: boolean;
        alwaysShowContent?: boolean;
      };
    expect(tip(true).confine).toBe(true);
    expect(tip(true).alwaysShowContent).toBe(true);
    expect(tip(false).confine).toBeUndefined();
    expect(tip(false).alwaysShowContent).toBeUndefined();
  });
});
