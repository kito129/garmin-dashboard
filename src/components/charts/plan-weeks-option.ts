import { format } from "date-fns";
import type { ChartPalette } from "@/lib/chart-theme";
import { addDays } from "@/lib/dates";
import { periodStart } from "@/lib/metrics/load";
import { formatHours } from "@/lib/metrics/units";
import { INTENSITIES, INTENSITY_LABEL } from "@/lib/training/estimate";
import { splitTotal } from "@/lib/training/intensity";
import { type PlanSummary, type PlanWeekRow, phaseBands, weekIndexAt } from "@/lib/training/plan-summary";
import { PHASE_LABEL, type Phase } from "@/lib/training/skeleton";
import { axisStyle, baseOption, tooltipBase, type EChartsOption } from "./echart";
import { tooltipRow } from "./stream-panels";

type Input = { summary: PlanSummary; palette: ChartPalette; today: string; raceName?: string };

const hours = (seconds: number) => seconds / 3600;
const pct = (x: number | null) => (x === null ? "–" : `${Math.round(x * 100)}%`);
const day = (date: string) => format(new Date(`${date}T12:00:00`), "d MMM");

// A phase's color, or a neutral blue when the plan has none (written by hand).
export const phaseColor = (phase: Phase | null, palette: ChartPalette) => (phase ? palette.phase[phase] : palette.series[0]);

// Phase bands behind the bars and lines for today and race week, shared by both views. They go on
// the first series, which must be a bar: on a category axis a bar's band spans whole categories.
function annotations({ summary, palette, today, raceName }: Input) {
  const { weeks } = summary;
  const dates = weeks.map((w) => w.weekStart);

  const bands = phaseBands(weeks).map(({ phase, first, last }) => [
    {
      xAxis: dates[first],
      name: PHASE_LABEL[phase],
      itemStyle: { color: palette.phase[phase], opacity: 0.12 },
      // A one-week phase has no room for its name.
      label: { show: last > first, position: "insideTop", color: palette.textSecondary, fontSize: 11 },
    },
    { xAxis: dates[last] },
  ]);

  const todayIndex = weekIndexAt(weeks, today);
  const raceIndex = weeks.findIndex((w) => w.raceWeek);
  // The label ends at its line, so a line near the right edge does not push its name off the chart.
  const line = (index: number, name: string, color: string, type: "dashed" | "solid") => ({
    xAxis: dates[index],
    lineStyle: { color, type, width: 1.5 },
    label: { formatter: () => name, color: palette.textSecondary, fontSize: 11, position: "end", align: "right", padding: [0, 4, 0, 0] },
  });
  const lines =
    todayIndex !== null && todayIndex === raceIndex
      ? [line(raceIndex, `${raceName ?? "Race"} · today`, palette.text, "solid")]
      : [
          ...(todayIndex === null ? [] : [line(todayIndex, "today", palette.muted, "dashed")]),
          ...(raceIndex === -1 ? [] : [line(raceIndex, raceName ?? "Race", palette.text, "solid")]),
        ];

  return {
    markArea: { silent: true, data: bands },
    markLine: { silent: true, symbol: "none", data: lines },
  };
}

// Everything the two views share: grid, axes and an axis tooltip that titles the hovered week and
// adds the rows each view builds for it.
function chrome({ summary, palette }: Input, rows: (week: PlanWeekRow) => string) {
  const axis = axisStyle(palette);
  return {
    ...baseOption(palette),
    tooltip: {
      ...tooltipBase(palette),
      trigger: "axis",
      axisPointer: { type: "shadow" },
      formatter: (params: unknown) => {
        const week = summary.weeks[(params as { dataIndex: number }[])[0]?.dataIndex];
        return week ? `<div style="min-width:170px">${weekTitle(week, palette)}${rows(week)}</div>` : "";
      },
    },
    grid: { left: 40, right: 16, top: 30, bottom: 28 },
    xAxis: {
      type: "category",
      data: summary.weeks.map((w) => w.weekStart),
      ...axis,
      splitLine: { show: false },
      axisLabel: { ...axis.axisLabel, hideOverlap: true, formatter: (value: string) => day(value) },
    },
    yAxis: {
      type: "value",
      min: 0,
      splitNumber: 3,
      ...axis,
      axisLine: { show: false },
      axisLabel: { ...axis.axisLabel, formatter: (v: number) => `${Math.round(v)} h` },
    },
  };
}

// The shared chrome for a view that brings its own y axes.
function chromeWithoutY(input: Input, rows: (week: PlanWeekRow) => string) {
  const { yAxis: _yAxis, ...rest } = chrome(input, rows);
  return rest;
}

function weekTitle(week: PlanWeekRow, palette: ChartPalette) {
  const tags = [week.phase ? PHASE_LABEL[week.phase] : null, week.cutback ? "easier week" : null, week.raceWeek ? "race week" : null].filter(Boolean);
  return `<div style="color:${palette.muted};margin-bottom:4px">Week ${week.index}${tags.length ? ` · ${tags.join(" · ")}` : ""}<br/>${day(week.weekStart)} – ${day(addDays(week.weekStart, 6))}</div>`;
}

// Planned hours per week, colored by phase, with the skeleton's target as a dashed line and the
// time done so far as a narrow bar inside each past week's bar.
export function planVolumeOption(input: Input): EChartsOption {
  const { summary, palette, today } = input;
  const { weeks } = summary;
  const thisWeek = periodStart(today, "week");
  const hasTargets = weeks.some((w) => w.targetS !== null);
  const base = chrome(input, () => "");
  const hasExecution = weeks.some((w) => w.weekStart <= thisWeek && w.execution !== null);

  return {
    // A hidden 0-100 axis for the execution line.
    yAxis: [base.yAxis, { type: "value", min: 0, max: 100, show: false }],
    ...chromeWithoutY(input, (week) => {
      const rows = [
        tooltipRow(phaseColor(week.phase, palette), "Planned", formatHours(week.plannedS), palette),
        week.targetS === null ? "" : tooltipRow(palette.text, "Target", formatHours(week.targetS), palette),
        week.weekStart <= thisWeek ? tooltipRow(palette.textSecondary, "Done", formatHours(week.doneS), palette) : "",
        week.weekStart <= thisWeek && week.adherence !== null ? tooltipRow(palette.textSecondary, "Adherence", pct(week.adherence), palette) : "",
        week.weekStart <= thisWeek && week.execution !== null ? tooltipRow(palette.series[1], "Execution", `${week.execution}%`, palette) : "",
        week.weekStart <= thisWeek && week.actualLoad > 0 ? tooltipRow(palette.textSecondary, "Load", `${week.actualLoad} of ${week.plannedLoad}${week.extraLoad ? ` (+${week.extraLoad} extra)` : ""}`, palette) : "",
      ].join("");
      return week.sessions === 0 ? `${rows}<div style="color:${palette.muted}">Nothing planned yet</div>` : rows;
    }),
    series: [
      {
        type: "bar",
        name: "Planned",
        barWidth: "70%",
        barGap: "-100%",
        data: weeks.map((w) => ({
          value: hours(w.plannedS),
          // An easier week is drawn lighter with a dashed outline, so it reads as such without color.
          itemStyle: {
            color: phaseColor(w.phase, palette),
            opacity: w.cutback ? 0.55 : 1,
            borderColor: phaseColor(w.phase, palette),
            borderWidth: w.cutback ? 1.5 : 0,
            borderType: "dashed",
            borderRadius: [3, 3, 0, 0],
          },
        })),
        emphasis: { disabled: true },
        ...annotations(input),
      },
      {
        type: "bar",
        name: "Done",
        barWidth: "30%",
        barGap: "-100%",
        z: 3,
        data: weeks.map((w) => (w.weekStart <= thisWeek ? hours(w.doneS) : null)),
        itemStyle: { color: palette.text, opacity: 0.75, borderRadius: [2, 2, 0, 0] },
        emphasis: { disabled: true },
      },
      ...(hasExecution
        ? [
            {
              type: "line",
              name: "Execution",
              yAxisIndex: 1,
              z: 5,
              data: weeks.map((w) => (w.weekStart <= thisWeek ? w.execution : null)),
              connectNulls: false,
              symbolSize: 5,
              lineStyle: { width: 1.5, color: palette.series[1] },
              itemStyle: { color: palette.series[1] },
              emphasis: { disabled: true },
            },
          ]
        : []),
      ...(hasTargets
        ? [
            {
              type: "line",
              name: "Target",
              z: 4,
              data: weeks.map((w) => (w.targetS === null ? null : hours(w.targetS))),
              connectNulls: false,
              symbolSize: 5,
              lineStyle: { width: 1.5, type: "dashed", color: palette.text },
              itemStyle: { color: palette.text },
              emphasis: { disabled: true },
            },
          ]
        : []),
    ],
  };
}

// Hours per week at each intensity, the hardest on top: planned as a wide light stack and, up to
// this week, what was done (every activity, planned or not, from heart-rate zones) as a narrow
// solid stack inside it. Strength and yoga are left out of both.
export function planIntensityOption(input: Input): EChartsOption {
  const { summary, palette, today } = input;
  const { weeks } = summary;
  const thisWeek = periodStart(today, "week");
  const past = (w: PlanWeekRow) => w.weekStart <= thisWeek;
  const share = (part: number, total: number) => (total > 0 ? ` · ${Math.round((part / total) * 100)}%` : "");

  return {
    ...chrome(input, (week) => {
      const plannedTotal = splitTotal(week.intensityS);
      const doneTotal = splitTotal(week.actualIntensityS);
      const rows = [...INTENSITIES].reverse().map((k) => {
        const planned = `${formatHours(week.intensityS[k])}${share(week.intensityS[k], plannedTotal)}`;
        const done = past(week) ? ` · done ${formatHours(week.actualIntensityS[k])}${share(week.actualIntensityS[k], doneTotal)}` : "";
        return tooltipRow(palette.intensity[k], INTENSITY_LABEL[k], `${planned}${done}`, palette);
      });
      const { planned, actual, target } = week.lowShare;
      const easy = past(week) && actual !== null ? tooltipRow(palette.text, "Easy share", `${pct(actual)} done · ${pct(planned)} planned · aim ${pct(target)}`, palette) : "";
      return rows.join("") + easy;
    }),
    series: [
      ...INTENSITIES.map((k, i) => ({
        type: "bar",
        name: INTENSITY_LABEL[k],
        stack: "planned",
        barWidth: "70%",
        barGap: "-100%",
        // Zero, not null: a week with nothing in it still answers the tooltip.
        data: weeks.map((w) => ({ value: hours(w.intensityS[k]), itemStyle: { opacity: past(w) ? 0.4 : 1 } })),
        itemStyle: { color: palette.intensity[k], borderColor: palette.surface, borderWidth: 1 },
        emphasis: { disabled: true },
        // Both views draw the phase bands and today/race lines from their first series.
        ...(i === 0 ? annotations(input) : {}),
      })),
      ...INTENSITIES.map((k) => ({
        type: "bar",
        name: `${INTENSITY_LABEL[k]} done`,
        stack: "done",
        barWidth: "30%",
        barGap: "-100%",
        z: 3,
        data: weeks.map((w) => (past(w) ? hours(w.actualIntensityS[k]) : null)),
        itemStyle: { color: palette.intensity[k], borderColor: palette.surface, borderWidth: 1 },
        emphasis: { disabled: true },
      })),
    ],
  };
}
