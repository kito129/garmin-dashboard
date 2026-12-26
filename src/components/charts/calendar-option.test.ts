import { describe, expect, it } from "vitest";
import { CHART_PALETTES } from "@/lib/chart-theme";
import type { CalendarData } from "@/lib/contract/training";
import { calendarOption } from "./calendar-option";

const palette = CHART_PALETTES.light;
const calendar: CalendarData = {
  days: [
    ["2026-05-01", 40],
    ["2026-05-02", 0],
    ["2026-05-03", 90],
  ],
  max: 90,
};

type Built = {
  calendar: unknown;
  visualMap: { max: number; inRange: { color: string[] } };
  series: { type: string; coordinateSystem: string; data: unknown[] }[];
  tooltip: { formatter: (p: unknown) => string; confine?: boolean; alwaysShowContent?: boolean };
};
const build = (touch?: boolean) =>
  calendarOption({ calendar, from: "2026-05-01", to: "2026-05-03", palette, touch }) as unknown as Built;

describe("calendarOption", () => {
  it("calendarOption uses the calendar coordinate with a heatmap series", () => {
    const option = build();
    expect(option.calendar).toBeDefined();
    expect(option.series[0].type).toBe("heatmap");
    expect(option.series[0].coordinateSystem).toBe("calendar");
    expect(option.series[0].data).toEqual(calendar.days);
  });

  it("calendarOption colors the cells with the heatmap ramp up to the busiest day", () => {
    const { visualMap } = build();
    expect(visualMap.max).toBe(calendar.max);
    expect(visualMap.inRange.color).toEqual(palette.heatmap.ramp);
  });

  it("calendarOption keeps the tooltip pinned inside the chart on a touch screen only", () => {
    const mouse = build().tooltip;
    expect(mouse.confine).toBeUndefined();
    expect(mouse.alwaysShowContent).toBeUndefined();
    expect(build(true).tooltip).toMatchObject({ alwaysShowContent: true, confine: true });
  });

  it("calendarOption formats the tooltip with the day and its load", () => {
    const text = build().tooltip.formatter({ value: ["2026-05-03", 90] });
    expect(text).toContain("Sun 3 May 2026");
    expect(text).toContain("Training load");
    expect(text).toContain("<b>90</b>");
  });
});
