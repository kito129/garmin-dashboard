import type { ChartPalette } from "@/lib/chart-theme";
import { valueDomain } from "@/lib/color";
import type { Streams } from "@/lib/fit/parse";
import type { Sport } from "@/lib/metrics/sport";
import type { Split } from "@/lib/metrics/splits";
import { axisStyle, baseOption, tooltipBase, type EChartsOption } from "./echart";
import { formatXFor, metricsFor, xAxisFor } from "@/lib/metrics/stream-metrics";
import { tooltipRow } from "./stream-panels";

const TOP = 12;
const PROFILE_H = 96;
const AXIS_H = 28;
const GRID = { left: 56, right: 12 };

export const splitsChartHeight = () => TOP + PROFILE_H + AXIS_H;

// The profile line of one metric over the distance; the bars of the splits are drawn below it.
export type SplitsMetric = "alt" | "power" | "cadence";

// Narrowest range a profile is stretched over: a flat route would otherwise turn a few meters of
// noise into hills.
const MIN_PROFILE_SPAN = { alt: 30, power: 40, cadence: 12 } as const;

const profileMetric = (metric: SplitsMetric, sport: Sport) => metricsFor(sport).find((m) => m.key === metric);

const profileSeries = (metric: SplitsMetric, streams: Streams, sport: Sport) =>
  profileMetric(metric, sport)?.extract(streams) ?? [];

export const hasProfile = (metric: SplitsMetric, streams: Streams, sport: Sport) =>
  profileSeries(metric, streams, sport).some((v) => v !== null);

export const profileLabel = (metric: SplitsMetric, sport: Sport) => profileMetric(metric, sport)?.label;

export const profileTitle = (metric: SplitsMetric, sport: Sport) => `${profileLabel(metric, sport)} profile`;

// Only used for sports with a route, so the distance axis is kilometers. The splits show as faint
// lines at their boundaries, to read the bars below against the route.
export function splitsOption({
  streams,
  splits,
  palette,
  sport,
  metric,
}: {
  streams: Streams;
  splits: Split[];
  palette: ChartPalette;
  sport: Sport;
  metric: SplitsMetric;
}): EChartsOption {
  const profile = profileMetric(metric, sport);
  const values = profileSeries(metric, streams, sport);
  const domain = valueDomain(values, MIN_PROFILE_SPAN[metric]);
  if (!profile || !domain) return baseOption(palette);

  const axis = axisStyle(palette);
  const formatX = formatXFor("distance");
  const xs = xAxisFor(streams, sport, "distance");
  const color = profile.color(palette);
  const extentKm = Math.max(xs.at(-1) ?? 0, (splits.at(-1)?.endM ?? 0) / 1000);

  return {
    ...baseOption(palette),
    axisPointer: { lineStyle: { color: palette.muted, width: 1 } },
    tooltip: {
      ...tooltipBase(palette),
      trigger: "axis",
      axisPointer: { type: "line", animation: false },
      formatter: (params: unknown) => {
        const [hit] = params as { value: [number, number | null] }[];
        if (!hit || hit.value[1] === null) return "";
        return `<div style="color:${palette.muted};margin-bottom:4px">${formatX(hit.value[0])}</div>${tooltipRow(
          color,
          profile.label,
          profile.format(hit.value[1]),
          palette,
        )}`;
      },
    },
    grid: { ...GRID, top: TOP, height: PROFILE_H },
    xAxis: {
      type: "value",
      min: 0,
      max: extentKm,
      ...axis,
      splitLine: { show: false },
      axisLabel: { ...axis.axisLabel, formatter: formatX },
    },
    yAxis: {
      type: "value",
      min: Math.floor(domain.min),
      max: Math.ceil(domain.max),
      splitNumber: 2,
      ...axis,
      axisLine: { show: false },
      axisLabel: { ...axis.axisLabel, formatter: (v: number) => profile.format(v) },
    },
    series: [
      {
        type: "line",
        data: xs.map((x, i) => [x, values[i]]),
        showSymbol: false,
        connectNulls: false,
        clip: true,
        sampling: "lttb",
        lineStyle: { width: 1.5, color, cap: "round", join: "round" },
        itemStyle: { color },
        areaStyle: { color, opacity: 0.15 },
        emphasis: { disabled: true },
        markLine: {
          silent: true,
          symbol: "none",
          label: { show: false },
          // Dashed and in the muted ink, so every split division reads against the area fill.
          lineStyle: { color: palette.muted, width: 1, type: "dashed", opacity: 0.55 },
          data: splits.slice(1).map((s) => ({ xAxis: s.startM / 1000 })),
        },
      },
    ],
  };
}
