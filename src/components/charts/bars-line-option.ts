import type { ChartPalette } from "@/lib/chart-theme";
import { touchOptions } from "./chart-touch";
import { axisStyle, baseOption, tooltipBase, type EChartsOption } from "./echart";
import { tooltipRow } from "./stream-panels";

// Space above the plot of a two-axis chart for the axis names: a 12px name and the gap to its axis.
const NAME_GAP = 8;
const NAMED_TOP = 36;

// `colors` colors each bar on its own and wins over `color` and `muted`.
export type BarsSeries = {
  name: string;
  values: (number | null)[];
  color: string;
  muted?: boolean[];
  colors?: string[];
};
export type LineSeries = { name: string; values: (number | null)[]; color: string; axis?: 0 | 1; dashed?: boolean };

// Bars with trend or cumulative lines over them, one category per label. A line on `axis: 1` gets a second
// y axis on the right (its values read with `format2`); a bar flagged in `muted` is drawn in the muted color.
// `titles` head the tooltip where the axis labels are short or blank. `signed` lets the y axis go below 0.
// With two y axes each is named and colored like its series: the left like the bars, the right like the first line
// on it. One y axis stays neutral. `touch` keeps the tooltip on screen after a finger lifts; leave it off for a mouse.
export function barsLineOption({
  labels,
  titles,
  bars,
  lines = [],
  format,
  format2 = format,
  signed = false,
  palette,
  touch = false,
}: {
  labels: string[];
  titles?: string[];
  bars: BarsSeries;
  lines?: LineSeries[];
  format: (v: number) => string;
  format2?: (v: number) => string;
  signed?: boolean;
  palette: ChartPalette;
  touch?: boolean;
}): EChartsOption {
  const axis = axisStyle(palette);
  const secondLine = lines.find((l) => l.axis === 1);
  const second = secondLine !== undefined;
  const fmt = (axisIndex: 0 | 1 | undefined) => (axisIndex === 1 ? format2 : format);
  const yAxis = (formatter: (v: number) => string, grid: boolean, named?: { name: string; color: string }) => ({
    type: "value" as const,
    min: signed ? undefined : 0,
    splitNumber: 4,
    ...axis,
    splitLine: { ...axis.splitLine, show: grid },
    axisLine: { show: false },
    axisLabel: { ...axis.axisLabel, formatter },
    ...(named && {
      name: named.name,
      // The name sits above the plot, on the side of its axis: the left one starts at the axis, the right one ends there.
      nameLocation: "end" as const,
      nameGap: NAME_GAP,
      nameTextStyle: { color: named.color, fontSize: 12, align: grid ? ("left" as const) : ("right" as const) },
      axisLine: { show: true, lineStyle: { color: named.color } },
      axisTick: { show: true, lineStyle: { color: named.color } },
      axisLabel: { ...axis.axisLabel, color: named.color, formatter },
    }),
  });

  return {
    ...baseOption(palette),
    grid: { left: 8, right: 8, top: second ? NAMED_TOP : 16, bottom: 28, containLabel: true },
    tooltip: {
      ...tooltipBase(palette),
      trigger: "axis",
      axisPointer: { type: "shadow" },
      ...(touch ? touchOptions().tooltip : {}),
      formatter: (params: unknown) => {
        const i = (params as { dataIndex: number }[])[0]?.dataIndex;
        if (i === undefined) return "";
        const rows = [
          bars.values[i] == null ? "" : tooltipRow(bars.color, bars.name, format(bars.values[i]), palette),
          ...lines.map((l) =>
            l.values[i] == null ? "" : tooltipRow(l.color, l.name, fmt(l.axis)(l.values[i]), palette),
          ),
        ];
        const note = bars.muted?.[i] ? `<div style="color:${palette.muted}">Partial period</div>` : "";
        return `<div style="min-width:150px"><div style="color:${palette.muted};margin-bottom:2px">${titles?.[i] ?? labels[i].replace("\n", " ")}</div>${note}${rows.join("")}</div>`;
      },
    },
    xAxis: {
      type: "category",
      data: labels,
      ...axis,
      splitLine: { show: false },
      axisLabel: { ...axis.axisLabel, interval: 0, hideOverlap: true, lineHeight: 12 },
    },
    yAxis: secondLine
      ? [
          yAxis(format, true, { name: bars.name, color: bars.color }),
          yAxis(format2, false, { name: secondLine.name, color: secondLine.color }),
        ]
      : [yAxis(format, true)],
    series: [
      {
        type: "bar",
        name: bars.name,
        barMaxWidth: 28,
        data: bars.values.map((value, i) => ({
          value,
          itemStyle: {
            color: bars.colors?.[i] ?? (bars.muted?.[i] ? palette.muted : bars.color),
            borderRadius: [3, 3, 0, 0],
          },
        })),
        emphasis: { disabled: true },
      },
      ...lines.map((l) => ({
        type: "line",
        name: l.name,
        yAxisIndex: l.axis === 1 ? 1 : 0,
        z: 3,
        data: l.values,
        connectNulls: false,
        showSymbol: false,
        lineStyle: { width: 2, color: l.color, type: l.dashed ? "dashed" : "solid" },
        itemStyle: { color: l.color },
        emphasis: { disabled: true },
      })),
    ],
  };
}
