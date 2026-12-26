import { format } from "date-fns";
import type { ChartPalette } from "@/lib/chart-theme";
import type { Effort, EffortSeries, EffortWindow } from "@/lib/metrics/best-efforts";
import { formatDuration, formatPace, parseLocal } from "@/lib/metrics/units";
import { touchOptions } from "./chart-touch";
import { axisStyle, baseOption, tooltipBase, type EChartsOption } from "./echart";
import { tooltipRow } from "./stream-panels";

// One distance: every run's best time in the window (dots) and the best-so-far line, which comes
// in from the window's left edge at the record set before it. Faster is up. `touch` keeps the tooltip on
// screen after a finger lifts; leave it off for a mouse.
export function bestEffortOption({
  effort,
  series,
  window,
  palette,
  touch = false,
}: {
  effort: Effort;
  series: EffortSeries;
  window: EffortWindow;
  palette: ChartPalette;
  touch?: boolean;
}): EChartsOption {
  const axis = axisStyle(palette);
  const at = (local: string) => parseLocal(local).getTime();

  return {
    ...baseOption(palette),
    grid: { left: 48, right: 16, top: 12, bottom: 28 },
    tooltip: {
      ...tooltipBase(palette),
      ...(touch ? touchOptions().tooltip : {}),
      trigger: "item",
      formatter: (params: unknown) => {
        const { dataIndex, seriesIndex } = params as { dataIndex: number; seriesIndex: number };
        const dot = series.dots[dataIndex];
        if (seriesIndex !== 0 || !dot) return "";
        return `<div style="color:${palette.muted}">${format(at(dot.startLocal), "d MMM yyyy")}</div>${tooltipRow(
          palette.series[0],
          effort.label,
          `${formatDuration(dot.seconds)} (${formatPace(effort.meters / dot.seconds)})`,
          palette,
        )}`;
      },
    },
    xAxis: {
      type: "time",
      // The window, so small multiples line up by date.
      min: at(`${window.from} 00:00:00`),
      max: at(`${window.to} 23:59:59`),
      ...axis,
      splitLine: { show: false },
      axisLabel: {
        ...axis.axisLabel,
        hideOverlap: true,
        formatter: { year: "{yyyy}", month: "{MMM}", day: "{d} {MMM}" },
      },
    },
    yAxis: {
      type: "value",
      inverse: true,
      ...series.axis,
      ...axis,
      axisLine: { show: false },
      axisLabel: { ...axis.axisLabel, formatter: formatDuration },
    },
    series: [
      {
        type: "scatter",
        data: series.dots.map((d) => [at(d.startLocal), d.seconds]),
        symbolSize: 8,
        itemStyle: { color: palette.series[0], borderColor: palette.surface, borderWidth: 2 },
      },
      {
        type: "line",
        step: "end",
        data: series.record.map((p) => [at(p.at), p.seconds]),
        showSymbol: false,
        silent: true,
        // The record can sit on the axis edge; draw it whole instead of clipping half the stroke.
        clip: false,
        lineStyle: { width: 2, color: palette.series[1] },
      },
    ],
  };
}
