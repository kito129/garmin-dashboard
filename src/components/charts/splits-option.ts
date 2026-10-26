import type { ChartPalette } from "@/lib/chart-theme";
import { rampColor, valueDomain } from "@/lib/color";
import type { Streams } from "@/lib/fit/parse";
import type { Sport } from "@/lib/metrics/sport";
import { averageSpeedMps, hrDomain, type Split, splitIndexAtKm } from "@/lib/metrics/splits";
import { formatDistance, formatSportSpeed, paceSeconds } from "@/lib/metrics/units";
import { axisStyle, baseOption, type EChartsOption } from "./echart";
import { formatXFor, tooltipRow, xAxisFor } from "./stream-panels";

const TOP = 12;
const ELEVATION_H = 96;
const GAP = 12;
const SEGMENTS_H = 40;
const AXIS_H = 28;
const GRID_SIDES = { left: 44, right: 12 };
// A flat route would otherwise stretch a few meters of noise across the whole plot.
const MIN_ELEVATION_SPAN_M = 30;

export const splitsChartHeight = (hasProfile: boolean) =>
  TOP + (hasProfile ? ELEVATION_H + GAP : 0) + SEGMENTS_H + AXIS_H;

export function hasElevation(streams: Streams) {
  return Boolean(streams.alt?.some((v) => v !== null));
}

// Elevation profile on top, one segment per split below it, both on the same distance axis.
// Segments are colored by the split's average heart rate. Only used for sports with a route, so
// the distance axis is kilometers.
export function splitsOption({
  streams,
  splits,
  palette,
  sport,
}: {
  streams: Streams;
  splits: Split[];
  palette: ChartPalette;
  sport: Sport;
}): EChartsOption {
  const axis = axisStyle(palette);
  const formatX = formatXFor("distance");
  const xs = xAxisFor(streams, sport, "distance");
  const alt = hasElevation(streams) ? streams.alt! : null;
  const altDomain = alt ? valueDomain(alt, MIN_ELEVATION_SPAN_M) : null;
  const segments = alt ? 1 : 0;
  const extentKm = Math.max(xs.at(-1) ?? 0, (splits.at(-1)?.endM ?? 0) / 1000);

  const hr = hrDomain(splits);
  const fill = (s: Split) =>
    s.avgHr === null || !hr ? palette.muted : rampColor(palette.hrRamp, (s.avgHr - hr.min) / (hr.max - hr.min));
  const averageMps = averageSpeedMps(splits);

  const tooltip = (params: unknown) => {
    const km = Number((params as { axisValue?: number | string }[])[0]?.axisValue);
    const split = splits[splitIndexAtKm(splits, km)];
    if (!split) return "";
    const pace = paceSeconds(split.avgSpeedMps);
    const delta =
      pace !== null && averageMps && sport !== "cycling" ? Math.round(pace - paceSeconds(averageMps)!) : null;
    const range = `${formatX(split.startM / 1000)} – ${formatX(split.endM / 1000)}`;
    const rows = [
      tooltipRow(
        palette.metric.speed,
        sport === "cycling" ? "Speed" : "Pace",
        formatSportSpeed(sport, split.avgSpeedMps),
        palette,
      ),
      split.avgHr === null ? "" : tooltipRow(palette.metric.hr, "Heart rate", `${Math.round(split.avgHr)} bpm`, palette),
      split.avgPower === null ? "" : tooltipRow(palette.metric.power, "Power", `${Math.round(split.avgPower)} W`, palette),
      tooltipRow(
        palette.metric.alt,
        "Elevation",
        `+${Math.round(split.elevGainM)} / −${Math.round(split.elevLossM)} m`,
        palette,
      ),
    ].join("");
    const note =
      delta !== null && delta !== 0
        ? `<div style="color:${palette.muted}">${delta > 0 ? "+" : "−"}${Math.abs(delta)}s vs average</div>`
        : "";
    return `<div style="min-width:170px"><div style="color:${palette.muted};margin-bottom:4px">Split ${split.index}${
      split.partial ? ` · ${formatDistance(split.distanceM)}` : ""
    } · ${range}</div>${rows}${note}</div>`;
  };

  const grids = [
    ...(alt ? [{ ...GRID_SIDES, top: TOP, height: ELEVATION_H }] : []),
    { ...GRID_SIDES, top: TOP + (alt ? ELEVATION_H + GAP : 0), height: SEGMENTS_H },
  ];

  return {
    ...baseOption(palette),
    axisPointer: { link: [{ xAxisIndex: "all" }], lineStyle: { color: palette.muted, width: 1 } },
    tooltip: {
      ...(baseOption(palette).tooltip as object),
      trigger: "axis",
      axisPointer: { type: "line", animation: false },
      formatter: tooltip,
    },
    grid: grids,
    xAxis: grids.map((_, i) => ({
      type: "value",
      gridIndex: i,
      min: 0,
      max: extentKm,
      ...axis,
      splitLine: { show: false },
      axisLabel: { ...axis.axisLabel, show: i === grids.length - 1, formatter: formatX },
    })),
    yAxis: [
      ...(altDomain
        ? [
            {
              type: "value",
              gridIndex: 0,
              min: Math.floor(altDomain.min),
              max: Math.ceil(altDomain.max),
              splitNumber: 2,
              ...axis,
              axisLine: { show: false },
              axisLabel: { ...axis.axisLabel, formatter: (v: number) => `${Math.round(v)} m` },
            },
          ]
        : []),
      { type: "value", gridIndex: segments, min: 0, max: 1, show: false },
    ],
    series: [
      ...(alt
        ? [
            {
              type: "line",
              xAxisIndex: 0,
              yAxisIndex: 0,
              data: xs.map((x, i) => [x, alt[i]]),
              showSymbol: false,
              connectNulls: false,
              clip: true,
              sampling: "lttb",
              lineStyle: { width: 1.5, color: palette.metric.alt, cap: "round", join: "round" },
              itemStyle: { color: palette.metric.alt },
              areaStyle: { color: palette.metric.alt, opacity: 0.15 },
              emphasis: { disabled: true },
            },
          ]
        : []),
      {
        type: "custom",
        xAxisIndex: segments,
        yAxisIndex: segments,
        clip: true,
        encode: { x: [0, 1] },
        data: splits.map((s, i) => [s.startM / 1000, s.endM / 1000, i]),
        renderItem: (
          params: { coordSys: { y: number; height: number } },
          api: { value: (dim: number) => number; coord: (point: number[]) => number[] },
        ) => {
          const split = splits[api.value(2)];
          const from = api.coord([api.value(0), 0])[0];
          const to = api.coord([api.value(1), 0])[0];
          return {
            type: "rect",
            shape: { x: from, y: params.coordSys.y, width: Math.max(1, to - from), height: params.coordSys.height },
            // The surface-colored stroke is the gap between neighbouring segments.
            style: { fill: fill(split), stroke: palette.surface, lineWidth: 2, opacity: split.partial ? 0.6 : 1 },
          };
        },
        emphasis: { disabled: true },
      },
      // Custom series do not feed an axis tooltip; this invisible line gives the segment grid one.
      {
        type: "line",
        xAxisIndex: segments,
        yAxisIndex: segments,
        data: splits.map((s) => [(s.startM + s.endM) / 2000, 0.5]),
        symbol: "none",
        lineStyle: { opacity: 0 },
        emphasis: { disabled: true },
      },
    ],
  };
}
