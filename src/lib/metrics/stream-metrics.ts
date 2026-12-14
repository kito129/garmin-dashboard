import type { ChartPalette } from "@/lib/chart-theme";
import type { Streams } from "@/lib/fit/parse";
import { niceRange } from "./axis";
import { rollingMean } from "./series";
import { hasRoute, type Sport } from "./sport";
import { movingTime } from "./splits";
import { formatDuration } from "./units";

// The metrics an activity's FIT streams can be drawn as, shared by the Data charts, the splits, the
// compare view and the route map. Kept free of ECharts so the map does not pull it in.

export type Series = (number | null)[];
export type XMode = "distance" | "time";

// In the order the panels stack, which is also the standard order for a chart's saved preferences.
export const METRIC_KEYS = ["pace", "speed", "hr", "power", "cadence", "alt", "vo", "gct", "vr", "stride"] as const;
export type MetricKey = (typeof METRIC_KEYS)[number];

// A metric that can be drawn in its own panel: how to pull it out of FIT streams and format it.
export type Metric = {
  key: MetricKey;
  label: string;
  color: (p: ChartPalette) => string;
  extract: (s: Streams) => Series | null;
  format: (v: number) => string;
  axisFormat?: (v: number) => string;
  // Lower is better (pace): the axis is flipped, and so is the route ramp.
  inverse?: boolean;
  area?: boolean;
};

const paceLabel = (secondsPerKm: number) => formatDuration(secondsPerKm);

// Running dynamics stay in the FIT units (mm, ms, %) so axis and color ranges round to whole numbers;
// only the labels convert. A zero is the sensor not reporting, not a measurement.
const dynamics = (values: Series | undefined) =>
  values
    ? rollingMean(
        values.map((v) => (v === 0 ? null : v)),
        5,
      )
    : null;

const RUNNING_DYNAMICS: Metric[] = [
  {
    key: "vo",
    label: "Vertical oscillation",
    color: (p) => p.metric.vo,
    extract: (s) => dynamics(s.vo),
    format: (mm) => `${(mm / 10).toFixed(1)} cm`,
    axisFormat: (mm) => (mm / 10).toFixed(1),
  },
  {
    key: "gct",
    label: "Ground contact",
    color: (p) => p.metric.gct,
    extract: (s) => dynamics(s.gct),
    format: (ms) => `${Math.round(ms)} ms`,
  },
  {
    key: "vr",
    label: "Vertical ratio",
    color: (p) => p.metric.vr,
    extract: (s) => dynamics(s.vr),
    format: (pct) => `${pct.toFixed(1)} %`,
    axisFormat: (pct) => pct.toFixed(1),
  },
  {
    key: "stride",
    label: "Stride length",
    color: (p) => p.metric.stride,
    extract: (s) => dynamics(s.stride),
    format: (mm) => `${(mm / 1000).toFixed(2)} m`,
    axisFormat: (mm) => (mm / 1000).toFixed(2),
  },
];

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
      extract: (s) =>
        s.cadence
          ? rollingMean(
              s.cadence.map((v) => (v === 0 ? null : v)),
              5,
            )
          : null,
      format: (v) => `${Math.round(v)} ${onFoot ? "spm" : "rpm"}`,
    });
  }
  if (sport === "running") metrics.push(...RUNNING_DYNAMICS);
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

// The metrics an activity actually recorded, with their values (a metric whose series is all null
// is left out).
export function recordedMetrics(streams: Streams, sport: Sport): { metric: Metric; values: Series }[] {
  return metricsFor(sport).flatMap((metric) => {
    const values = metric.extract(streams);
    return values?.some((v) => v !== null) ? [{ metric, values }] : [];
  });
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

// The values between two percentiles (nulls skipped); with few points simply the min and max.
export function percentileRange(values: Series, lower: number, upper: number) {
  const sorted = values.filter((v): v is number => v !== null).sort((a, b) => a - b);
  if (!sorted.length) return undefined;
  return { min: sorted[Math.floor(sorted.length * lower)], max: sorted[Math.ceil(sorted.length * upper) - 1] };
}

// Axis range from the 2nd-98th percentile so a slow first step or a GPS spike doesn't flatten
// the whole panel (outliers are clipped at the edge, the tooltip still shows them), rounded to a
// clean step so tick labels are round numbers.
export function robustRange(values: Series, pace = false) {
  const range = percentileRange(values, 0.02, 0.98);
  return range && niceRange(range.min, range.max, pace);
}

// The range a route is colored over: 5th-95th percentile, not rounded. Rounding to an axis step
// can double a pace range (a trail's walked climbs), and every color would crowd into one end.
export const colorRange = (values: Series) => percentileRange(values, 0.05, 0.95);
