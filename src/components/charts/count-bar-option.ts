import type { ChartPalette } from "@/lib/chart-theme";
import type { CountBar } from "@/lib/metrics/frequency";
import { touchOptions } from "./chart-touch";
import { axisStyle, baseOption, tooltipBase, type EChartsOption } from "./echart";
import { tooltipRow } from "./stream-panels";

// Value labels stay readable up to this many bars; beyond, the tooltip carries them.
const MAX_LABELLED = 18;

// A small column chart of counts: values on top of the bars (when there are few enough), no y axis.
// `touch` keeps the tooltip on screen after a finger lifts; leave it off for a mouse.
export function countBarOption({
  bars,
  palette,
  touch = false,
}: {
  bars: CountBar[];
  palette: ChartPalette;
  touch?: boolean;
}): EChartsOption {
  const axis = axisStyle(palette);
  const color = palette.series[0];
  const max = Math.max(1, ...bars.map((b) => b.value));

  return {
    ...baseOption(palette),
    grid: { left: 8, right: 8, top: 18, bottom: 34 },
    tooltip: {
      ...tooltipBase(palette),
      trigger: "axis",
      axisPointer: { type: "shadow" },
      ...(touch ? touchOptions().tooltip : {}),
      formatter: (params: unknown) => {
        const bar = bars[(params as { dataIndex: number }[])[0]?.dataIndex];
        if (!bar) return "";
        const note = bar.note ? `<div style="color:${palette.muted}">${bar.note}</div>` : "";
        return `<div style="color:${palette.muted};margin-bottom:2px">${bar.title}</div>${note}${tooltipRow(color, "Workouts", String(bar.value), palette)}`;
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
