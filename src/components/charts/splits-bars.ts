import type { ChartPalette } from "@/lib/chart-theme";
import type { Sport } from "@/lib/metrics/sport";
import { averageSpeedMps, type Split } from "@/lib/metrics/splits";
import { formatDistance, formatSportSpeed, paceSeconds } from "@/lib/metrics/units";
import { touchOptions } from "./chart-touch";
import { axisStyle, baseOption, tooltipBase, type EChartsOption } from "./echart";
import { formatXFor, metricsFor } from "@/lib/metrics/stream-metrics";
import { tooltipRow } from "./stream-panels";

// One horizontal bar per split: the bar length is the split's average of one metric.
export type SplitBarMetric = "pace" | "hr" | "power" | "cadence";

const ROW_HEIGHT = 28;
// Value labels at the bar ends stay readable up to this many splits; beyond, the tooltip carries them.
const MAX_LABELLED = 16;
const NO_VALUE = "–";

export const splitBarsHeight = (splits: number) => Math.max(160, splits * ROW_HEIGHT + 40);

export type SplitBarSpec = {
  // Row label in the tooltip.
  name: string;
  caption: string;
  color: (p: ChartPalette) => string;
  // Bar length, null when the split has no value.
  value: (s: Split) => number | null;
  label: (s: Split) => string;
  // The reference line: the average over the full splits, in the units of `value`.
  average: (splits: Split[]) => { value: number; label: string } | null;
};

// Mean of the full splits weighted by their duration; a partial last split would skew a plain mean.
function durationWeightedMean(splits: Split[], pick: (s: Split) => number | null): number | null {
  let sum = 0;
  let time = 0;
  for (const s of splits) {
    const v = pick(s);
    if (s.partial || v === null) continue;
    sum += v * s.durationS;
    time += s.durationS;
  }
  return time ? sum / time : null;
}

// Name, color and number format of a bar are those of the metric's stream panel (stream-panels.ts), so
// a split chart and the panels of the same activity never disagree.
const PICK: Record<Exclude<SplitBarMetric, "pace">, (s: Split) => number | null> = {
  hr: (s) => s.avgHr,
  power: (s) => s.avgPower,
  cadence: (s) => s.avgCadence,
};

// A swim is cut into laps (an interval between two rests), not into fixed distances.
const unitOf = (sport: Sport) => (sport === "swimming" ? "lap" : "split");

// The swim has no pace stream panel (the Data chart is time based), so its bars bring their own name and color.
const SWIM_PACE = { label: "Pace", color: (p: ChartPalette) => p.metric.speed };

// Null when the sport has no such metric (no cadence for racket sports).
export function splitBarSpec(metric: SplitBarMetric, sport: Sport): SplitBarSpec | null {
  const panels = metricsFor(sport);
  if (metric === "pace") {
    const panel = sport === "swimming" ? SWIM_PACE : panels.find((m) => m.key === "pace" || m.key === "speed");
    if (!panel) return null;
    return {
      name: panel.label,
      caption: `Average ${panel.label.toLowerCase()} per ${unitOf(sport)} · longer bar is faster`,
      color: panel.color,
      // Bar length is speed (km/h), so a longer bar is a faster split; the label shows pace for foot sports.
      value: (s) => (s.avgSpeedMps === null ? null : s.avgSpeedMps * 3.6),
      label: (s) => formatSportSpeed(sport, s.avgSpeedMps),
      average: (splits) => {
        const mps = averageSpeedMps(splits);
        return mps === null ? null : { value: mps * 3.6, label: formatSportSpeed(sport, mps) };
      },
    };
  }
  const panel = panels.find((m) => m.key === metric);
  if (!panel) return null;
  const pick = PICK[metric];
  return {
    name: panel.label,
    caption: `Average ${panel.label.toLowerCase()} per ${unitOf(sport)}`,
    color: panel.color,
    value: pick,
    label: (s) => {
      const v = pick(s);
      return v === null ? NO_VALUE : panel.format(v);
    },
    average: (splits) => {
      const value = durationWeightedMean(splits, pick);
      return value === null ? null : { value, label: panel.format(value) };
    },
  };
}

// The bars start below the smallest value so that a few percent between splits is still visible.
export const barAxisMin = (values: number[]) =>
  values.length ? Math.max(0, Math.floor(Math.min(...values) * 0.8)) : 0;

const BAR_METRICS: SplitBarMetric[] = ["pace", "hr", "power", "cadence"];

// Every figure the split has, so the tooltip answers whichever tab is open.
function splitTooltip(split: Split, splits: Split[], sport: Sport, palette: ChartPalette) {
  const swim = sport === "swimming";
  const formatX = formatXFor("distance");
  const averageMps = averageSpeedMps(splits);
  // Pace is per 100 m in the pool, per km on foot.
  const per = swim ? 100 : 1000;
  const pace = paceSeconds(split.avgSpeedMps, per);
  const delta =
    pace !== null && averageMps && sport !== "cycling" ? Math.round(pace - paceSeconds(averageMps, per)!) : null;
  const rows = BAR_METRICS.map((m) => {
    const spec = splitBarSpec(m, sport);
    return !spec || spec.value(split) === null
      ? ""
      : tooltipRow(spec.color(palette), spec.name, spec.label(split), palette);
  }).join("");
  const alt = metricsFor(sport).find((m) => m.key === "alt");
  const elevation = alt
    ? tooltipRow(
        alt.color(palette),
        alt.label,
        `+${Math.round(split.elevGainM)} / −${Math.round(split.elevLossM)} m`,
        palette,
      )
    : "";
  const note =
    delta !== null && delta !== 0
      ? `<div style="color:${palette.muted}">${delta > 0 ? "+" : "−"}${Math.abs(delta)}s vs average</div>`
      : "";
  const range = swim
    ? `${Math.round(split.startM)} – ${Math.round(split.endM)} m`
    : `${formatX(split.startM / 1000)} – ${formatX(split.endM / 1000)}`;
  return `<div style="min-width:170px"><div style="color:${palette.muted};margin-bottom:4px">${swim ? "Lap" : "Split"} ${split.index}${
    split.partial ? ` · ${formatDistance(split.distanceM)}` : ""
  } · ${range}</div>${rows}${elevation}${note}</div>`;
}

export function splitBarsOption({
  splits,
  sport,
  metric,
  palette,
  touch = false,
}: {
  splits: Split[];
  sport: Sport;
  metric: SplitBarMetric;
  palette: ChartPalette;
  // A touch screen taps a bar and keeps the tooltip until a tap outside. Leave it off for a mouse.
  touch?: boolean;
}): EChartsOption {
  const spec = splitBarSpec(metric, sport);
  if (!spec) return baseOption(palette);
  const axis = axisStyle(palette);
  const color = spec.color(palette);
  const average = spec.average(splits);
  const labelled = splits.length <= MAX_LABELLED;
  const min = barAxisMin(splits.map(spec.value).filter((v): v is number => v !== null));

  return {
    ...baseOption(palette),
    grid: { left: 36, right: labelled ? 72 : 16, top: 24, bottom: 8 },
    tooltip: {
      ...tooltipBase(palette),
      trigger: "item",
      ...(touch && touchOptions().tooltip),
      formatter: (params: unknown) => {
        const split = splits[(params as { dataIndex: number }).dataIndex];
        return split ? splitTooltip(split, splits, sport, palette) : "";
      },
    },
    xAxis: { type: "value", min, ...axis, axisLabel: { show: false } },
    yAxis: {
      type: "category",
      inverse: true,
      data: splits.map((s) => String(s.index)),
      ...axis,
      axisLine: { show: false },
      splitLine: { show: false },
    },
    series: [
      {
        type: "bar",
        barMaxWidth: 18,
        // A split without a value gets a zero-length bar, so its row still carries the "–" label.
        data: splits.map((s) => ({
          value: spec.value(s) ?? min,
          itemStyle: { color, opacity: s.partial ? 0.45 : 1, borderRadius: [0, 4, 4, 0] },
        })),
        label: labelled
          ? {
              show: true,
              position: "right",
              color: palette.textSecondary,
              fontSize: 11,
              formatter: (p: { dataIndex: number }) => spec.label(splits[p.dataIndex]),
            }
          : undefined,
        markLine: average
          ? {
              silent: true,
              symbol: "none",
              lineStyle: { color: palette.muted, type: "solid", width: 1 },
              // The y axis is inverted (split 1 on top), so "start" puts the label above the chart.
              label: {
                position: "start",
                rotate: 0,
                color: palette.muted,
                fontSize: 11,
                formatter: `avg ${average.label}`,
              },
              data: [{ xAxis: average.value }],
            }
          : undefined,
        emphasis: { disabled: true },
      },
    ],
  };
}
