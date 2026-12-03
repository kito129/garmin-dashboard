import type { ChartPalette } from "@/lib/chart-theme";
import { axisStyle, baseOption, tooltipBase, type EChartsOption } from "./echart";
import { tooltipRow } from "./stream-panels";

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
export function barsLineOption({
  labels,
  titles,
  bars,
  lines = [],
  format,
  format2 = format,
  signed = false,
  palette,
}: {
  labels: string[];
  titles?: string[];
  bars: BarsSeries;
  lines?: LineSeries[];
  format: (v: number) => string;
  format2?: (v: number) => string;
  signed?: boolean;
  palette: ChartPalette;
}): EChartsOption {
  const axis = axisStyle(palette);
  const second = lines.some((l) => l.axis === 1);
  const fmt = (axisIndex: 0 | 1 | undefined) => (axisIndex === 1 ? format2 : format);
  const yAxis = (formatter: (v: number) => string, grid: boolean) => ({
    type: "value" as const,
    min: signed ? undefined : 0,
    splitNumber: 4,
    ...axis,
    splitLine: { ...axis.splitLine, show: grid },
    axisLine: { show: false },
    axisLabel: { ...axis.axisLabel, formatter },
  });

  return {
    ...baseOption(palette),
    grid: { left: 8, right: 8, top: 16, bottom: 28, containLabel: true },
    tooltip: {
      ...tooltipBase(palette),
      trigger: "axis",
      axisPointer: { type: "shadow" },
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
    yAxis: second ? [yAxis(format, true), yAxis(format2, false)] : [yAxis(format, true)],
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
