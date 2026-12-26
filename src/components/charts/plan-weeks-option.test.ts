import { describe, expect, it } from "vitest";
import { CHART_PALETTES } from "@/lib/chart-theme";
import type { PlanSummary, PlanWeekRow } from "@/lib/training/plan-summary";
import { planIntensityOption, planVolumeOption } from "./plan-weeks-option";

const split = (low: number, moderate: number, high: number) => ({ low, moderate, high });
const row = (index: number, weekStart: string, over: Partial<PlanWeekRow> = {}): PlanWeekRow => ({
  weekStart,
  index,
  phase: "base",
  cutback: false,
  raceWeek: false,
  goalName: null,
  recovery: false,
  targetS: null,
  plannedS: 3600 * 5,
  doneS: 3600 * 4,
  sessions: 5,
  plannedLoad: 400,
  intensityS: split(3600 * 4, 1800, 1800),
  actualIntensityS: split(3600, 3600, 3600 * 2),
  adherence: 0.8,
  execution: 70,
  actualLoad: 450,
  extraLoad: 80,
  lowShare: { planned: 0.8, actual: 0.25, target: 0.8 },
  ...over,
});

const summary = {
  weeks: [row(1, "2026-10-26"), row(2, "2026-11-02"), row(3, "2026-11-09", { execution: null, adherence: null })],
  totals: {},
} as unknown as PlanSummary;
const input = { summary, palette: CHART_PALETTES.light, today: "2026-11-04" };

type Series = { name: string; stack?: string; data: unknown[]; yAxisIndex?: number };
type Tip = { tooltip: { confine?: boolean; alwaysShowContent?: boolean } };

describe("planIntensityOption", () => {
  it("stacks planned and done separately, done only up to this week", () => {
    const series = planIntensityOption(input).series as Series[];
    expect(series.filter((s) => s.stack === "planned")).toHaveLength(3);
    const done = series.filter((s) => s.stack === "done");
    expect(done).toHaveLength(3);
    expect(done[2].data).toEqual([2, 2, null]); // high: 2 h in each past week, nothing ahead
  });

  it("planIntensityOption keeps the tooltip pinned inside the chart on a touch screen only", () => {
    const mouse = planIntensityOption(input) as unknown as Tip;
    expect(mouse.tooltip.alwaysShowContent).toBeUndefined();
    expect(mouse.tooltip.confine).toBeUndefined();
    const touch = planIntensityOption({ ...input, touch: true }) as unknown as Tip;
    expect(touch.tooltip.alwaysShowContent).toBe(true);
    expect(touch.tooltip.confine).toBe(true);
  });
});

describe("planVolumeOption", () => {
  it("draws execution on its own 0-100 axis for past weeks", () => {
    const option = planVolumeOption(input);
    const line = (option.series as Series[]).find((s) => s.name === "Execution")!;
    expect(line.yAxisIndex).toBe(1);
    expect(line.data).toEqual([70, 70, null]);
    expect((option.yAxis as unknown[]).length).toBe(2);
  });

  it("planVolumeOption keeps the tooltip pinned inside the chart on a touch screen only", () => {
    const mouse = planVolumeOption(input) as unknown as Tip;
    expect(mouse.tooltip.alwaysShowContent).toBeUndefined();
    expect(mouse.tooltip.confine).toBeUndefined();
    const touch = planVolumeOption({ ...input, touch: true }) as unknown as Tip;
    expect(touch.tooltip.alwaysShowContent).toBe(true);
    expect(touch.tooltip.confine).toBe(true);
  });
});

describe("a season", () => {
  it("draws a line for every race, each with its own name", () => {
    const weeks = [
      row(1, "2026-10-26"),
      row(2, "2026-11-02"),
      row(3, "2026-11-09", { raceWeek: true, goalName: "Half" }),
      row(4, "2026-11-16", { raceWeek: true, goalName: "VBS" }),
    ];
    const option = planVolumeOption({ ...input, summary: { weeks, totals: {} } as unknown as PlanSummary });
    const planned = (
      option.series as { markLine?: { data: { xAxis: string; label: { formatter: () => string } }[] } }[]
    )[0];
    const lines = planned.markLine!.data.map((l) => [l.xAxis, l.label.formatter()]);
    expect(lines).toContainEqual(["2026-11-09", "Half"]);
    expect(lines).toContainEqual(["2026-11-16", "VBS"]);
  });
});
