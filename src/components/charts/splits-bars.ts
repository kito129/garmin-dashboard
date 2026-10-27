import type { ChartPalette } from "@/lib/chart-theme";
import type { Sport } from "@/lib/metrics/sport";
import { averageSpeedMps, type Split } from "@/lib/metrics/splits";
import { formatDistance, formatSportSpeed, paceSeconds } from "@/lib/metrics/units";
import { axisStyle, baseOption, tooltipBase, type EChartsOption } from "./echart";
import { formatXFor, metricsFor, tooltipRow } from "./stream-panels";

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

function streamSpec(
  key: "hr" | "power" | "cadence",
  sport: Sport,
  pick: (s: Split) => number | null,
  color: SplitBarSpec["color"],
  name: string,
): SplitBarSpec {
  const format = metricsFor(sport).find((m) => m.key === key)?.format ?? ((v: number) => String(Math.round(v)));
  return {
    name,
    caption: `Average ${name.toLowerCase()} per split`,
    color,
    value: pick,
    label: (s) => {
      const v = pick(s);
      return v === null ? NO_VALUE : format(v);
    },
    average: (splits) => {
      const value = durationWeightedMean(splits, pick);
      return value === null ? null : { value, label: format(value) };
    },
  };
}

export function splitBarSpec(metric: SplitBarMetric, sport: Sport): SplitBarSpec {
  switch (metric) {
    case "pace": {
      const name = sport === "cycling" ? "Speed" : "Pace";
      return {
        name,
        caption: `Average ${name.toLowerCase()} per split · longer bar is faster`,
        color: (p) => p.metric.speed,
        // Bar length is speed (km/h), so a longer bar is a faster split; the label shows pace for foot sports.
        value: (s) => (s.avgSpeedMps === null ? null : s.avgSpeedMps * 3.6),
        label: (s) => formatSportSpeed(sport, s.avgSpeedMps),
        average: (splits) => {
          const mps = averageSpeedMps(splits);
          return mps === null ? null : { value: mps * 3.6, label: formatSportSpeed(sport, mps) };
        },
      };
    }
    case "hr":
      return streamSpec("hr", sport, (s) => s.avgHr, (p) => p.metric.hr, "Heart rate");
    case "power":
      return streamSpec("power", sport, (s) => s.avgPower, (p) => p.metric.power, "Power");
    case "cadence":
      return streamSpec("cadence", sport, (s) => s.avgCadence, (p) => p.metric.cadence, "Cadence");
  }
}

// The bars start below the smallest value so that a few percent between splits is still visible.
export const barAxisMin = (values: number[]) => (values.length ? Math.max(0, Math.floor(Math.min(...values) * 0.8)) : 0);

const BAR_METRICS: SplitBarMetric[] = ["pace", "hr", "power", "cadence"];

// Every figure the split has, so the tooltip answers whichever tab is open.
function splitTooltip(split: Split, splits: Split[], sport: Sport, palette: ChartPalette) {
  const formatX = formatXFor("distance");
  const averageMps = averageSpeedMps(splits);
  const pace = paceSeconds(split.avgSpeedMps);
  const delta = pace !== null && averageMps && sport !== "cycling" ? Math.round(pace - paceSeconds(averageMps)!) : null;
  const rows = BAR_METRICS.map((m) => {
    const spec = splitBarSpec(m, sport);
    return spec.value(split) === null ? "" : tooltipRow(spec.color(palette), spec.name, spec.label(split), palette);
  }).join("");
  const elevation = tooltipRow(
    palette.metric.alt,
    "Elevation",
    `+${Math.round(split.elevGainM)} / −${Math.round(split.elevLossM)} m`,
    palette,
  );
  const note =
    delta !== null && delta !== 0
      ? `<div style="color:${palette.muted}">${delta > 0 ? "+" : "−"}${Math.abs(delta)}s vs average</div>`
      : "";
  const range = `${formatX(split.startM / 1000)} – ${formatX(split.endM / 1000)}`;
  return `<div style="min-width:170px"><div style="color:${palette.muted};margin-bottom:4px">Split ${split.index}${
    split.partial ? ` · ${formatDistance(split.distanceM)}` : ""
  } · ${range}</div>${rows}${elevation}${note}</div>`;
}

export function splitBarsOption({
  splits,
  sport,
  metric,
  palette,
}: {
  splits: Split[];
  sport: Sport;
  metric: SplitBarMetric;
  palette: ChartPalette;
}): EChartsOption {
  const axis = axisStyle(palette);
  const spec = splitBarSpec(metric, sport);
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
              label: { position: "start", rotate: 0, color: palette.muted, fontSize: 11, formatter: `avg ${average.label}` },
              data: [{ xAxis: average.value }],
            }
          : undefined,
        emphasis: { disabled: true },
      },
    ],
  };
}
