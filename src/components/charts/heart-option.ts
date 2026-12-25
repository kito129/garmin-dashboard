import { format } from "date-fns";
import type { ChartPalette } from "@/lib/chart-theme";
import { touchOptions } from "./chart-touch";
import { axisStyle, baseOption, tooltipBase, type EChartsOption } from "./echart";
import { tooltipRow } from "./stream-panels";

// Heart rate through one day: `heartRate` is [epoch ms, bpm] pairs. The resting heart rate is a line across the
// chart, and the y axis always reaches it, even when every reading of the day is above it.
// `touch` keeps the tooltip on screen after a finger lifts; leave it off for a mouse.
export function heartOption({
  palette,
  heartRate,
  restingHr,
  touch = false,
}: {
  palette: ChartPalette;
  heartRate: [number, number][];
  restingHr: number | null | undefined;
  touch?: boolean;
}): EChartsOption {
  const axis = axisStyle(palette);
  return {
    ...baseOption(palette),
    grid: { left: 48, right: 16, top: 16, bottom: 28 },
    tooltip: {
      ...tooltipBase(palette),
      ...(touch ? touchOptions().tooltip : {}),
      trigger: "axis",
      formatter: (params: unknown) => {
        const [p] = params as { value: [number, number] }[];
        return p
          ? `${format(p.value[0], "HH:mm")}${tooltipRow(palette.metric.hr, "Heart rate", `${p.value[1]} bpm`, palette)}`
          : "";
      },
    },
    xAxis: {
      type: "time",
      ...axis,
      splitLine: { show: false },
      axisLabel: { ...axis.axisLabel, formatter: "{HH}:{mm}" },
    },
    yAxis: {
      type: "value",
      scale: true,
      ...(restingHr
        ? {
            min: (value: { min: number }) => Math.min(value.min, restingHr),
            max: (value: { max: number }) => Math.max(value.max, restingHr),
          }
        : {}),
      ...axis,
      axisLine: { show: false },
    },
    series: [
      {
        type: "line",
        data: heartRate,
        showSymbol: false,
        lineStyle: { width: 1.5, color: palette.metric.hr },
        itemStyle: { color: palette.metric.hr },
        markLine: restingHr
          ? {
              silent: true,
              symbol: "none",
              lineStyle: { color: palette.muted, type: "solid", width: 1 },
              label: { formatter: `Resting ${restingHr}`, color: palette.muted, position: "insideEndTop" },
              data: [{ yAxis: restingHr }],
            }
          : undefined,
      },
    ],
  };
}
