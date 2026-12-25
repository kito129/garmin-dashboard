import { format } from "date-fns";
import type { ChartPalette } from "@/lib/chart-theme";
import { touchOptions } from "./chart-touch";
import { axisStyle, baseOption, tooltipBase, type EChartsOption } from "./echart";
import { tooltipRow } from "./stream-panels";

// Heart rate through one day: `heartRate` is [epoch ms, bpm] pairs. The resting heart rate is a line across the
// chart, and the y axis always reaches it, even when every reading of the day is above or below it.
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
  // A fixed min or max switches off the chart's own rounding for that end, so set one only when the resting line
  // would fall outside the data. Plain loop: a day has thousands of points.
  let dataMin = Infinity;
  let dataMax = -Infinity;
  for (const [, bpm] of heartRate) {
    if (bpm < dataMin) dataMin = bpm;
    if (bpm > dataMax) dataMax = bpm;
  }
  const resting = restingHr
    ? { ...(restingHr < dataMin ? { min: restingHr } : {}), ...(restingHr > dataMax ? { max: restingHr } : {}) }
    : {};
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
      ...resting,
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
