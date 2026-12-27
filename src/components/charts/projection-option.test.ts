import { describe, expect, it } from "vitest";
import { CHART_PALETTES } from "@/lib/chart-theme";
import type { PlanProjection } from "@/lib/contract/plans";
import { projectionOption } from "./projection-option";

const palette = CHART_PALETTES.light;
const day = (date: string, ctl: number, projected: boolean) => ({
  date,
  load: 50,
  ctl,
  atl: ctl + 10,
  tsb: ctl - 20,
  projected,
});
const days = [
  day("2026-05-01", 40, false),
  day("2026-05-02", 41, false),
  day("2026-05-03", 42, false),
  day("2026-05-04", 43, true),
];
const projection: PlanProjection = { days, until: "2026-05-04", raceDay: days[3], lastPlanned: "2026-05-04" };

type Built = {
  series: {
    name: string;
    data: (number | null)[];
    markLine?: { data: { name: string; xAxis: string; label: { formatter: string } }[] };
  }[];
  tooltip: { confine?: boolean; alwaysShowContent?: boolean; formatter: (params: unknown) => string };
};
// What ECharts hands an axis tooltip: one entry per series, so two per metric.
const axisParams = (dataIndex: number) => Array.from({ length: 6 }, () => ({ dataIndex }));
const count = (text: string, part: string) => text.split(part).length - 1;
const build = (p: PlanProjection = projection, touch?: boolean) =>
  projectionOption({ projection: p, today: "2026-05-03", raceName: "Marathon", palette, touch }) as unknown as Built;

describe("projectionOption", () => {
  it("projectionOption names the today and race lines", () => {
    const marks = build().series[0].markLine!.data;
    expect(marks.map((d) => d.name)).toEqual(["Today", "Race"]);
    expect(marks.map((d) => d.label.formatter)).toEqual(["today", "Marathon"]);
    expect(marks.map((d) => d.xAxis)).toEqual(["2026-05-03", "2026-05-04"]);
  });

  it("projectionOption draws a solid and a dashed line per metric that join at the last real day", () => {
    const { series } = build();
    expect(series.map((s) => s.name)).toEqual([
      "Fitness (CTL)",
      "Fitness (CTL)",
      "Fatigue (ATL)",
      "Fatigue (ATL)",
      "Form (TSB)",
      "Form (TSB)",
    ]);
    expect(series[0].data).toEqual([40, 41, 42, null]);
    expect(series[1].data).toEqual([null, null, 42, 43]);
    expect(series[2].data).toEqual([50, 51, 52, null]);
    expect(series[3].data).toEqual([null, null, 52, 53]);
    expect(series[4].data).toEqual([20, 21, 22, null]);
    expect(series[5].data).toEqual([null, null, 22, 23]);
  });

  it("projection tooltip lists each metric once", () => {
    const { formatter } = build().tooltip;
    // A real day, the last real day (where both lines hold a value) and a projected day.
    for (const i of [0, 2, 3]) {
      const text = formatter(axisParams(i));
      expect(text).toContain(days[i].date);
      for (const name of ["Fitness (CTL)", "Fatigue (ATL)", "Form (TSB)"]) expect(count(text, name)).toBe(1);
    }
    const last = formatter(axisParams(2));
    expect(last).toContain(">42<");
    expect(last).toContain(">52<");
    expect(last).toContain(">22<");
    expect(formatter([])).toBe("");
  });

  it("projectionOption draws no race line without a race day", () => {
    const marks = build({ ...projection, raceDay: null }).series[0].markLine!.data;
    expect(marks.map((d) => d.name)).toEqual(["Today"]);
  });

  it("projectionOption keeps the tooltip pinned inside the chart on a touch screen only", () => {
    const mouse = build().tooltip;
    expect(mouse.alwaysShowContent).toBeUndefined();
    expect(mouse.confine).toBeUndefined();
    const touch = build(projection, true).tooltip;
    expect(touch.alwaysShowContent).toBe(true);
    expect(touch.confine).toBe(true);
  });
});
