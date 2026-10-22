import type { ChartPalette } from "@/lib/chart-theme";
import type { Streams } from "@/lib/fit/parse";
import { rollingMean } from "@/lib/metrics/series";
import { hasRoute, type Sport } from "@/lib/metrics/sport";
import { movingTime } from "@/lib/metrics/splits";
import { formatDuration } from "@/lib/metrics/units";
import { axisStyle, baseOption, type EChartsOption } from "./echart";

export type Series = (number | null)[];
export type XMode = "distance" | "time";

// A metric that can be drawn in its own panel: how to pull it out of FIT streams and format it.
export type Metric = {
  key: string;
  label: string;
  color: (p: ChartPalette) => string;
  extract: (s: Streams) => Series | null;
  format: (v: number) => string;
  axisFormat?: (v: number) => string;
  inverse?: boolean;
  area?: boolean;
};

export const PANEL_HEIGHT = 112;
export const ZOOM_BAND = 56;

const paceLabel = (secondsPerKm: number) => formatDuration(secondsPerKm);

export function metricsFor(sport: Sport): Metric[] {
  const onFoot = sport === "running" || sport === "hiking";
  const metrics: Metric[] = [];
  if (sport !== "swimming") {
    metrics.push(
      onFoot
        ? {
            key: "pace",
            label: "Pace",
            color: (p) => p.metric.speed,
            // Pace explodes while standing still; hide anything slower than 30 min/km.
            extract: (s) =>
              s.speed ? rollingMean(s.speed, 9).map((v) => (v === null || v < 1000 / 1800 ? null : 1000 / v)) : null,
            format: (v) => `${paceLabel(v)} /km`,
            axisFormat: paceLabel,
            inverse: true,
          }
        : {
            key: "speed",
            label: "Speed",
            color: (p) => p.metric.speed,
            extract: (s) => (s.speed ? rollingMean(s.speed, 9).map((v) => (v === null ? null : v * 3.6)) : null),
            format: (v) => `${v.toFixed(1)} km/h`,
          },
    );
  }
  metrics.push({
    key: "hr",
    label: "Heart rate",
    color: (p) => p.metric.hr,
    extract: (s) => s.hr ?? null,
    format: (v) => `${Math.round(v)} bpm`,
  });
  metrics.push({
    key: "power",
    label: "Power",
    color: (p) => p.metric.power,
    extract: (s) => (s.power ? rollingMean(s.power, 5) : null),
    format: (v) => `${Math.round(v)} W`,
  });
  if (sport !== "racket") {
    metrics.push({
      key: "cadence",
      label: "Cadence",
      color: (p) => p.metric.cadence,
      extract: (s) => (s.cadence ? rollingMean(s.cadence.map((v) => (v === 0 ? null : v)), 5) : null),
      format: (v) => `${Math.round(v)} ${onFoot ? "spm" : "rpm"}`,
    });
  }
  if (hasRoute(sport)) {
    metrics.push({
      key: "alt",
      label: "Elevation",
      color: (p) => p.metric.alt,
      extract: (s) => s.alt ?? null,
      format: (v) => `${Math.round(v)} m`,
      area: true,
    });
  }
  return metrics;
}

export function xAxisFor(streams: Streams, sport: Sport, mode: XMode) {
  if (mode === "distance" && streams.dist && hasRoute(sport)) {
    let last = 0;
    return streams.dist.map((d) => (last = d ?? last) / 1000);
  }
  return movingTime(streams).map((s) => s / 60);
}

export const formatXFor = (mode: XMode) =>
  mode === "distance" ? (v: number) => `${v.toFixed(v < 10 ? 2 : 1)} km` : (v: number) => formatDuration(v * 60);

const NICE = [1, 2, 2.5, 5];
const PACE_STEPS = [5, 10, 15, 20, 30, 60, 120, 300, 600, 900, 1800];

function niceStep(span: number, ticks: number, pace: boolean): number {
  const raw = span / ticks;
  if (pace) return PACE_STEPS.find((s) => s >= raw) ?? 3600;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  return (NICE.find((m) => m * magnitude >= raw) ?? 10) * magnitude;
}

// Axis range from the 2nd-98th percentile so a slow first step or a GPS spike doesn't flatten
// the whole panel (outliers are clipped at the edge, the tooltip still shows them), rounded to a
// clean step so tick labels are round numbers.
export function robustRange(values: Series, pace = false) {
  const sorted = values.filter((v): v is number => v !== null).sort((a, b) => a - b);
  if (!sorted.length) return undefined;
  // With few points the percentiles are simply the min and max.
  const lo = sorted[Math.floor(sorted.length * 0.02)];
  const hi = sorted[Math.ceil(sorted.length * 0.98) - 1];
  const interval = niceStep(Math.max(hi - lo, 1), 3, pace);
  const min = Math.floor(lo / interval) * interval;
  const max = Math.ceil(hi / interval) * interval;
  return max > min ? { min, max, interval } : { min: min - interval, max: max + interval, interval };
}

export type PanelSeries = { name: string; color: string; xs: number[]; values: Series };
export type Panel = { metric: Metric; series: PanelSeries[] };

// Stacked panels, one metric each, sharing one x axis, crosshair and zoom (never two y-scales on
// one plot). Several series in a panel are the same metric for different activities.
export function stackedOption({
  panels,
  palette,
  formatX,
  tooltip,
}: {
  panels: Panel[];
  palette: ChartPalette;
  formatX: (v: number) => string;
  tooltip: (params: unknown) => string;
}): EChartsOption {
  const axis = axisStyle(palette);
  const xMax = Math.max(0, ...panels.flatMap((panel) => panel.series.map((s) => s.xs.at(-1) ?? 0)));
  const allX = panels.map((_, i) => i);

  return {
    ...baseOption(palette),
    axisPointer: { link: [{ xAxisIndex: "all" }], lineStyle: { color: palette.muted, width: 1 } },
    tooltip: {
      ...(baseOption(palette).tooltip as object),
      trigger: "axis",
      axisPointer: { type: "line", animation: false },
      formatter: tooltip,
    },
    grid: panels.map((_, i) => ({ left: 56, right: 16, top: 24 + i * PANEL_HEIGHT, height: PANEL_HEIGHT - 36 })),
    xAxis: panels.map((_, i) => ({
      type: "value",
      gridIndex: i,
      min: 0,
      max: xMax,
      ...axis,
      splitLine: { show: false },
      axisLabel: { ...axis.axisLabel, show: i === panels.length - 1, formatter: formatX },
    })),
    yAxis: panels.map(({ metric, series }, i) => ({
      type: "value",
      gridIndex: i,
      scale: true,
      ...(metric.area ? {} : robustRange(series.flatMap((s) => s.values), metric.key === "pace")),
      inverse: metric.inverse,
      name: metric.label,
      // On an inverted axis "end" is the bottom; the label always sits above the panel.
      nameLocation: metric.inverse ? "start" : "end",
      nameGap: 8,
      nameTextStyle: { color: palette.textSecondary, fontSize: 12, align: "left", padding: [0, 0, 0, -48] },
      ...axis,
      axisLine: { show: false },
      axisLabel: { ...axis.axisLabel, formatter: metric.axisFormat ?? ((v: number) => String(Math.round(v))) },
    })),
    dataZoom: [
      { type: "inside", xAxisIndex: allX, filterMode: "none" },
      {
        type: "slider",
        xAxisIndex: allX,
        filterMode: "none",
        height: 20,
        bottom: 12,
        borderColor: palette.grid,
        fillerColor: "rgba(128,128,128,0.12)",
        dataBackground: { lineStyle: { color: palette.axis }, areaStyle: { color: palette.grid } },
        labelFormatter: (value: number) => formatX(value),
        textStyle: { color: palette.muted },
      },
    ],
    series: panels.flatMap(({ metric, series }, i) =>
      series.map((s) => ({
        type: "line",
        name: s.name,
        xAxisIndex: i,
        yAxisIndex: i,
        data: s.xs.map((x, j) => [x, s.values[j]]),
        showSymbol: false,
        connectNulls: false,
        clip: true,
        sampling: "lttb",
        lineStyle: { width: 2, color: s.color, cap: "round", join: "round" },
        itemStyle: { color: s.color },
        areaStyle: metric.area && series.length === 1 ? { color: s.color, opacity: 0.1 } : undefined,
        emphasis: { disabled: true },
      })),
    ),
  };
}

// Tooltip row: a short line key in the series color, the label in secondary ink, the value bold.
export function tooltipRow(color: string, label: string, value: string, palette: ChartPalette) {
  return `<div style="display:flex;align-items:center;gap:12px;justify-content:space-between">
    <span style="display:flex;align-items:center;gap:6px;color:${palette.textSecondary}">
      <span style="width:12px;height:2px;background:${color};display:inline-block"></span>${label}
    </span><b>${value}</b></div>`;
}
