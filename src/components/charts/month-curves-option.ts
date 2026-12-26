import { format } from "date-fns";
import type { ChartPalette } from "@/lib/chart-theme";
import type { MonthCurve } from "@/lib/contract/analysis";
import { formatNumber } from "@/lib/metrics/units";
import { touchOptions } from "./chart-touch";
import { axisStyle, baseOption, tooltipBase, type EChartsOption } from "./echart";
import { tooltipRow } from "./stream-panels";

const monthName = (month: string) => format(new Date(`${month}T12:00:00`), "MMM yyyy");

// A "#rrggbb" color `t` of the way from `a` to `b`; `b` when either is not in that form.
function mix(a: string, b: string, t: number): string {
  const rgb = (c: string) => (/^#[0-9a-f]{6}$/i.test(c) ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) : null);
  const from = rgb(a);
  const to = rgb(b);
  if (!from || !to) return b;
  return `#${from
    .map((v, i) =>
      Math.round(v + (to[i] - v) * t)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

// Km cumulated by day of month, one line per month. Past months go from the muted color, for the oldest, to
// halfway to series[0], so the current month in full series[0] stands apart; it is drawn over the mean of the
// months, a thick dashed line.
export function monthCurvesOption({
  curves,
  average,
  palette,
  touch = false,
}: {
  curves: MonthCurve[];
  average: (number | null)[];
  palette: ChartPalette;
  // A touch screen keeps the tooltip after the finger lifts. Leave it off for a mouse.
  touch?: boolean;
}): EChartsOption {
  const axis = axisStyle(palette);
  const current = curves.length - 1;
  const colors = curves.map((_, i) =>
    i === current ? palette.series[0] : mix(palette.muted, palette.series[0], (0.5 * i) / Math.max(1, current - 1)),
  );
  const days = Array.from({ length: 31 }, (_, d) => String(d + 1));

  return {
    ...baseOption(palette),
    grid: { left: 8, right: 8, top: 16, bottom: 28, containLabel: true },
    tooltip: {
      ...tooltipBase(palette),
      trigger: "axis",
      ...(touch ? touchOptions().tooltip : {}),
      formatter: (params: unknown) => {
        const day = (params as { dataIndex: number }[])[0]?.dataIndex;
        if (day === undefined) return "";
        const row = (color: string, name: string, v: number | null | undefined) =>
          v == null ? "" : tooltipRow(color, name, formatNumber(v, 0, " km"), palette);
        const rows = [
          row(palette.training.fitness, "Average", average[day]),
          ...curves.map((c, i) => row(colors[i], monthName(c.month), c.km[day])).reverse(),
        ];
        return `<div style="min-width:150px"><div style="color:${palette.muted};margin-bottom:2px">Day ${day + 1}</div>${rows.join("")}</div>`;
      },
    },
    xAxis: {
      type: "category",
      data: days,
      boundaryGap: false,
      ...axis,
      splitLine: { show: false },
      axisLabel: { ...axis.axisLabel, interval: 4 },
    },
    yAxis: {
      type: "value",
      min: 0,
      splitNumber: 4,
      ...axis,
      axisLine: { show: false },
      axisLabel: { ...axis.axisLabel, formatter: (v: number) => `${Math.round(v)}` },
    },
    series: [
      ...curves.map((c, i) => ({
        type: "line",
        name: monthName(c.month),
        data: c.km,
        connectNulls: false,
        showSymbol: false,
        z: i === current ? 60 : 2 + i,
        lineStyle: { width: i === current ? 3 : 1.5, color: colors[i] },
        itemStyle: { color: colors[i] },
        emphasis: { disabled: true },
      })),
      {
        type: "line",
        name: "Average",
        data: average,
        connectNulls: false,
        showSymbol: false,
        z: 50,
        lineStyle: { width: 3.5, type: "dashed", color: palette.training.fitness },
        itemStyle: { color: palette.training.fitness },
        emphasis: { disabled: true },
      },
    ],
  };
}
