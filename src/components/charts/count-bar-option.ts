import type { ChartPalette } from "@/lib/chart-theme";
import { axisStyle, baseOption, type EChartsOption } from "./echart";
import { tooltipRow } from "./stream-panels";

// Value labels stay readable up to this many bars; beyond, the tooltip carries them.
const MAX_LABELLED = 18;

export type CountBar = {
  // Short axis label ("Mon"), and the full name for the tooltip ("Monday").
  label: string;
  title: string;
  value: number;
  // A line under the title in the tooltip, for a bar that needs a caveat.
  note?: string;
  // A bar that is low for a reason other than training, drawn pale.
  muted?: boolean;
};

// A small column chart of counts: values on top of the bars (when there are few enough), no y axis.
export function countBarOption({
  bars,
  color,
  noun,
  palette,
}: {
  bars: CountBar[];
  color: string;
  noun: string;
  palette: ChartPalette;
}): EChartsOption {
  const axis = axisStyle(palette);
  const max = Math.max(1, ...bars.map((b) => b.value));

  return {
    ...baseOption(palette),
    grid: { left: 8, right: 8, top: 18, bottom: 34 },
    tooltip: {
      ...(baseOption(palette).tooltip as object),
      trigger: "axis",
      axisPointer: { type: "shadow" },
      formatter: (params: unknown) => {
        const bar = bars[(params as { dataIndex: number }[])[0]?.dataIndex];
        if (!bar) return "";
        const note = bar.note ? `<div style="color:${palette.muted}">${bar.note}</div>` : "";
        return `<div style="color:${palette.muted};margin-bottom:2px">${bar.title}</div>${note}${tooltipRow(color, noun, String(bar.value), palette)}`;
      },
    },
    xAxis: {
      type: "category",
      data: bars.map((b) => b.label),
      ...axis,
      splitLine: { show: false },
      axisLabel: { ...axis.axisLabel, interval: 0, hideOverlap: true, lineHeight: 12 },
    },
    // Headroom for the value labels above the tallest bar.
    yAxis: { type: "value", show: false, min: 0, max: Math.ceil(max * 1.2) },
    series: [
      {
        type: "bar",
        barMaxWidth: 28,
        data: bars.map((b) => ({
          value: b.value,
          itemStyle: { color, borderRadius: [4, 4, 0, 0], opacity: b.muted ? 0.45 : 1 },
        })),
        label: { show: bars.length <= MAX_LABELLED, position: "top", color: palette.textSecondary, fontSize: 11 },
        emphasis: { disabled: true },
      },
    ],
  };
}
