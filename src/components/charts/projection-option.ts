import type { ChartPalette } from "@/lib/chart-theme";
import type { PlanProjection } from "@/lib/contract/plans";
import { touchOptions } from "./chart-touch";
import { axisStyle, baseOption, tooltipBase, type EChartsOption } from "./echart";
import { tooltipRow } from "./stream-panels";

// The same colors as the training load charts on the Trends page.
const SERIES = [
  { key: "ctl", name: "Fitness (CTL)", color: (p: ChartPalette) => p.training.fitness },
  { key: "atl", name: "Fatigue (ATL)", color: (p: ChartPalette) => p.training.fatigue },
  { key: "tsb", name: "Form (TSB)", color: (p: ChartPalette) => p.training.form },
] as const;

// Fitness, fatigue and form so far (solid) and as the plan would take them (dashed).
// `touch` keeps the tooltip on screen after a finger lifts; leave it off for a mouse.
export function projectionOption({
  projection,
  today,
  raceName,
  palette,
  touch = false,
}: {
  projection: PlanProjection;
  today: string;
  raceName?: string;
  palette: ChartPalette;
  touch?: boolean;
}): EChartsOption {
  const dates = projection.days.map((d) => d.date);
  const lastReal = projection.days.findLastIndex((d) => !d.projected);
  const series = SERIES.flatMap((s) => {
    const color = s.color(palette);
    const values = projection.days.map((d) => Math.round(d[s.key]));
    return [
      {
        name: s.name,
        type: "line",
        showSymbol: false,
        lineStyle: { color, width: 2 },
        itemStyle: { color },
        data: values.map((v, j) => (j <= lastReal ? v : null)),
      },
      // The projection starts at the last real day so the two lines join.
      {
        name: s.name,
        type: "line",
        showSymbol: false,
        lineStyle: { color, width: 2, type: "dashed" },
        itemStyle: { color },
        data: values.map((v, j) => (j >= lastReal ? v : null)),
      },
    ];
  });
  const marks = [
    {
      name: "Today",
      xAxis: today,
      label: { formatter: "today", color: palette.muted },
      lineStyle: { color: palette.axis },
    },
    ...(projection.raceDay
      ? [
          {
            name: "Race",
            xAxis: projection.raceDay.date,
            label: { formatter: raceName ?? "race", color: palette.text },
            lineStyle: { color: palette.text },
          },
        ]
      : []),
  ];
  (series[0] as Record<string, unknown>).markLine = { symbol: "none", silent: true, data: marks };

  return {
    ...baseOption(palette),
    grid: { left: 40, right: 16, top: 32, bottom: 28 },
    legend: { top: 0, data: SERIES.map((s) => s.name), textStyle: { color: palette.textSecondary } },
    tooltip: {
      ...tooltipBase(palette),
      ...(touch ? touchOptions().tooltip : {}),
      trigger: "axis",
      // Each metric is two series (solid and dashed): read the day itself so it shows once.
      formatter: (params: unknown) => {
        const i = (params as { dataIndex: number }[])[0]?.dataIndex;
        const d = i === undefined ? undefined : projection.days[i];
        if (!d) return "";
        const rows = SERIES.map((s) => tooltipRow(s.color(palette), s.name, String(Math.round(d[s.key])), palette));
        return `<div style="min-width:150px"><div style="color:${palette.muted};margin-bottom:2px">${d.date}</div>${rows.join("")}</div>`;
      },
    },
    xAxis: {
      type: "category",
      data: dates,
      ...axisStyle(palette),
      axisLabel: { ...axisStyle(palette).axisLabel, formatter: (d: string) => d.slice(5) },
    },
    yAxis: { type: "value", ...axisStyle(palette) },
    series,
  };
}
