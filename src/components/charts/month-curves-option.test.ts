import { describe, expect, it } from "vitest";
import { CHART_PALETTES } from "@/lib/chart-theme";
import { monthCurvesOption } from "./month-curves-option";

const palette = CHART_PALETTES.light;
const curve = (month: string, km: number) => ({ month, km: Array.from({ length: 31 }, (_, d) => (d + 1) * km) });
const curves = [curve("2026-10-01", 1), curve("2026-11-01", 2), curve("2026-12-01", 3)];
const average = Array.from({ length: 31 }, (_, d) => (d + 1) * 2);

type Series = { name: string; lineStyle: { color: string; type?: string; width: number } };

describe("monthCurvesOption", () => {
  const series = monthCurvesOption({ curves, average, palette }).series as Series[];

  it("draws one line per month plus the average", () => {
    expect(series).toHaveLength(curves.length + 1);
  });

  it("colors the current month series[0] and the oldest muted", () => {
    expect(series[2].lineStyle.color).toBe(palette.series[0]);
    expect(series[0].lineStyle.color).toBe(palette.muted);
  });

  it("draws the average thick, dashed and in the fitness color", () => {
    const avg = series[3];
    expect(avg.lineStyle.type).toBe("dashed");
    expect(avg.lineStyle.color).toBe(palette.training.fitness);
    expect(avg.lineStyle.width).toBeGreaterThan(series[2].lineStyle.width);
  });
});
