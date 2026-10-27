import type { ChartPalette } from "@/lib/chart-theme";
import { rampColor, valueDomain } from "@/lib/color";
import type { Streams } from "@/lib/fit/parse";
import type { Sport } from "@/lib/metrics/sport";
import { averageSpeedMps, hrDomain, type Split, splitIndexAtKm } from "@/lib/metrics/splits";
import { formatDistance, formatSportSpeed, paceSeconds } from "@/lib/metrics/units";
import { axisStyle, baseOption, tooltipBase, type EChartsOption } from "./echart";
import { formatXFor, metricsFor, tooltipRow, xAxisFor } from "./stream-panels";

const TOP = 12;
const PROFILE_H = 96;
const GAP = 12;
const SEGMENTS_H = 40;
const AXIS_H = 28;
const GRID_SIDES = { left: 56, right: 12 };
// How far inside a split the tooltip anchor points sit, in km (10 cm).
const ANCHOR_INSET_KM = 1e-4;
const ANCHOR_SERIES = "split anchors";

const segmentsTop = (withProfile: boolean) => TOP + (withProfile ? PROFILE_H + GAP : 0);

export const splitsChartHeight = (withProfile: boolean) => segmentsTop(withProfile) + SEGMENTS_H + AXIS_H;

// One chart per metric: the profile line on top and, below it, the splits colored by a value.
// Elevation keeps the heart rate coloring; power and cadence are colored by their own average.
export type SplitsMetric = "alt" | "power" | "cadence";

// Narrowest range a profile is stretched over: a flat route would otherwise turn a few meters of
// noise into hills.
const MIN_PROFILE_SPAN = { alt: 30, power: 40, cadence: 12 } as const;
// Same for the average colors of the splits, as with heart rate (8 bpm).
const MIN_SPLIT_SPAN = { power: 20, cadence: 6 } as const;

const profileMetric = (metric: SplitsMetric, sport: Sport) => metricsFor(sport).find((m) => m.key === metric);

const profileSeries = (metric: SplitsMetric, streams: Streams, sport: Sport) =>
  profileMetric(metric, sport)?.extract(streams) ?? [];

export const hasProfile = (metric: SplitsMetric, streams: Streams, sport: Sport) =>
  profileSeries(metric, streams, sport).some((v) => v !== null);

export const profileLabel = (metric: SplitsMetric, sport: Sport) => profileMetric(metric, sport)?.label;

export const profileTitle = (metric: SplitsMetric, sport: Sport) => `${profileLabel(metric, sport)} profile`;

type SplitPaint = {
  name: string;
  value: (s: Split) => number | null;
  domain: (splits: Split[]) => { min: number; max: number } | null;
  ramp: (p: ChartPalette) => string[];
  format: (v: number) => string;
};

// What colors the split segments of each chart.
export function splitPaint(metric: SplitsMetric, sport: Sport): SplitPaint {
  if (metric === "alt") {
    return {
      name: "heart rate",
      value: (s) => s.avgHr,
      domain: hrDomain,
      ramp: (p) => p.hrRamp,
      format: (v) => `${Math.round(v)} bpm`,
    };
  }
  const value = metric === "power" ? (s: Split) => s.avgPower : (s: Split) => s.avgCadence;
  return {
    name: metric,
    value,
    domain: (splits) => valueDomain(splits.map(value), MIN_SPLIT_SPAN[metric]),
    ramp: (p) => (metric === "power" ? p.powerRamp : p.cadenceRamp),
    format: profileMetric(metric, sport)?.format ?? ((v) => String(Math.round(v))),
  };
}

// The profile of one metric on top, one segment per split below it, both on the same distance
// axis. Only used for sports with a route, so the distance axis is kilometers.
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
  const axis = axisStyle(palette);
  const formatX = formatXFor("distance");
  const xs = xAxisFor(streams, sport, "distance");
  const profile = profileMetric(metric, sport);
  const values = profileSeries(metric, streams, sport);
  const profileDomain = valueDomain(values, MIN_PROFILE_SPAN[metric]);
  const profileColor = profile?.color(palette) ?? palette.muted;
  const segmentsGrid = profileDomain ? 1 : 0;
  const extentKm = Math.max(xs.at(-1) ?? 0, (splits.at(-1)?.endM ?? 0) / 1000);

  const paint = splitPaint(metric, sport);
  const domain = paint.domain(splits);
  const fill = (s: Split) => {
    const v = paint.value(s);
    return v === null || !domain ? palette.muted : rampColor(paint.ramp(palette), (v - domain.min) / (domain.max - domain.min));
  };
  const averageMps = averageSpeedMps(splits);
  const cadenceFormat = metricsFor(sport).find((m) => m.key === "cadence")?.format;

  const tooltip = (params: unknown) => {
    // Read the anchor line, not the first series: the profile line is sampled, so its nearest
    // point can sit a bucket (tens of meters) past a split boundary.
    const hits = params as { seriesName?: string; axisValue?: number | string }[];
    const km = Number((hits.find((p) => p.seriesName === ANCHOR_SERIES) ?? hits[0])?.axisValue);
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
      split.avgCadence === null || !cadenceFormat
        ? ""
        : tooltipRow(palette.metric.cadence, "Cadence", cadenceFormat(split.avgCadence), palette),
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
    ...(profileDomain ? [{ ...GRID_SIDES, top: TOP, height: PROFILE_H }] : []),
    { ...GRID_SIDES, top: segmentsTop(Boolean(profileDomain)), height: SEGMENTS_H },
  ];

  return {
    ...baseOption(palette),
    axisPointer: { link: [{ xAxisIndex: "all" }], lineStyle: { color: palette.muted, width: 1 } },
    tooltip: {
      ...tooltipBase(palette),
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
      ...(profileDomain
        ? [
            {
              type: "value",
              gridIndex: 0,
              min: Math.floor(profileDomain.min),
              max: Math.ceil(profileDomain.max),
              splitNumber: 2,
              ...axis,
              axisLine: { show: false },
              axisLabel: { ...axis.axisLabel, formatter: (v: number) => profile!.format(v) },
            },
          ]
        : []),
      { type: "value", gridIndex: segmentsGrid, min: 0, max: 1, show: false },
    ],
    series: [
      ...(profileDomain
        ? [
            {
              type: "line",
              xAxisIndex: 0,
              yAxisIndex: 0,
              data: xs.map((x, i) => [x, values[i]]),
              showSymbol: false,
              connectNulls: false,
              clip: true,
              sampling: "lttb",
              lineStyle: { width: 1.5, color: profileColor, cap: "round", join: "round" },
              itemStyle: { color: profileColor },
              areaStyle: { color: profileColor, opacity: 0.15 },
              emphasis: { disabled: true },
            },
          ]
        : []),
      {
        type: "custom",
        xAxisIndex: segmentsGrid,
        yAxisIndex: segmentsGrid,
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
        // Axis tooltips snap to the nearest point of every series on the axis, and this one would
        // offer each split's start; the anchor line below is the only one that should answer.
        tooltip: { show: false },
        emphasis: { disabled: true },
      },
      // Invisible anchors just inside both ends of every split, one line per grid so the tooltip
      // has them whichever grid the cursor is over. Whatever the cursor is nearest to then lies in
      // the split under it, so the tooltip never names a neighbour.
      ...grids.map((_, grid) => ({
        type: "line",
        name: ANCHOR_SERIES,
        xAxisIndex: grid,
        yAxisIndex: grid,
        data: splits.flatMap((s) => {
          const y = grid === segmentsGrid ? 0.5 : Math.floor(profileDomain!.min);
          return [
            [s.startM / 1000 + ANCHOR_INSET_KM, y],
            [s.endM / 1000 - ANCHOR_INSET_KM, y],
          ];
        }),
        symbol: "none",
        lineStyle: { opacity: 0 },
        emphasis: { disabled: true },
      })),
    ],
  };
}
