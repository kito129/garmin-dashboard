import type { LinearFit } from "../metrics/stats";
import type { Sport } from "../metrics/sport";

export type { LinearFit };

export const RUN_FILTERS = ["all", "road", "trail"] as const;
export type RunFilter = (typeof RUN_FILTERS)[number];

// Runs under this distance, such as warm-ups, are left out when `excludeShort` is set.
export const SHORT_RUN_M = 2000;

// Widths offered for the distance histogram, in km.
export const DISTANCE_BINS_KM = [1, 2, 5, 10] as const;
export type DistanceBinKm = (typeof DISTANCE_BINS_KM)[number];

export type AnalysisParams = {
  from?: string;
  to: string;
  run: RunFilter;
  excludeShort: boolean;
  binKm: DistanceBinKm;
};

// What the run selection and the scatter charts read: everything but the histogram width.
export type RangeParams = Omit<AnalysisParams, "binKm">;

// One run with the summary fields the analysis needs (SI units, no raw JSON, no streams).
export type RawRun = {
  id: number;
  name: string | null;
  startLocal: string;
  sport: Sport;
  typeKey: string;
  distanceM: number | null;
  movingS: number | null;
  durationS: number | null;
  avgSpeedMps: number | null;
  maxSpeedMps: number | null;
  gapMps: number | null;
  avgHr: number | null;
  maxHr: number | null;
  avgCadence: number | null;
  maxCadence: number | null;
  elevGainM: number | null;
  elevLossM: number | null;
  avgPowerW: number | null;
  maxPowerW: number | null;
  strideM: number | null;
  verticalRatio: number | null;
  verticalOscillationCm: number | null;
  gctMs: number | null;
  steps: number | null;
  bodyBatteryDelta: number | null;
  trainingLoad: number | null;
  // Garmin's training effect label (AEROBIC_BASE, TEMPO, ...).
  teLabel: string | null;
  zoneS: number[] | null;
};

// Months from `from` to `to`; the trends are 3-month trailing means. `partial` marks a month the range covers in part.
export type RunMonths = {
  months: string[];
  km: number[];
  kmTrend: (number | null)[];
  count: number[];
  countTrend: (number | null)[];
  partial: boolean[];
};

// Km cumulated by day of month: 31 values, null past the month's last day and past `to`.
export type MonthCurve = { month: string; km: (number | null)[] };

// One bar per run in the range; the trend is a 10-run trailing mean.
export type RunBars = {
  dates: string[];
  ids: number[];
  km: number[];
  kmTrend: (number | null)[];
  cumulativeKm: number[];
};

export type YearTotal = { year: number; km: number; count: number; avgKm: number };

// Progress toward the yearly km goal in the year of `to`. Shares are 0..1.
export type GoalProgress = {
  year: number;
  goalKm: number;
  km: number;
  share: number;
  expectedShare: number;
  projectedKm: number;
};

export type RunVolume = {
  months: RunMonths;
  curves: { curves: MonthCurve[]; average: (number | null)[] };
  runs: RunBars;
  weekdays: number[];
  years: YearTotal[];
  goal: GoalProgress | null;
};

// A run plus the columns derived once on the server. Paces are s/km; `day` is the epoch day of `startLocal`;
// `restDays` counts the days since the previous run in the list.
export type RunRow = RawRun & {
  day: number;
  paceS: number | null;
  bestPaceS: number | null;
  gapS: number | null;
  ef: number | null;
  restDays: number | null;
};

export const RUN_FIELD_KEYS = [
  "day",
  "distanceM",
  "movingS",
  "paceS",
  "bestPaceS",
  "gapS",
  "avgHr",
  "maxHr",
  "avgCadence",
  "maxCadence",
  "elevGainM",
  "elevLossM",
  "avgPowerW",
  "maxPowerW",
  "strideM",
  "verticalRatio",
  "verticalOscillationCm",
  "gctMs",
  "steps",
  "bodyBatteryDelta",
  "trainingLoad",
  "ef",
  "restDays",
] as const satisfies readonly (keyof RunRow)[];
export type RunFieldKey = (typeof RUN_FIELD_KEYS)[number];

export type RunFieldKind = "date" | "km" | "duration" | "pace" | "hr" | "number" | "percent";

// `unit` is what a value reads in, shown after it; two fields share a chart axis only when kind and unit match.
export const RUN_FIELD_META: Record<RunFieldKey, { label: string; kind: RunFieldKind; unit: string }> = {
  day: { label: "Date", kind: "date", unit: "" },
  distanceM: { label: "Distance", kind: "km", unit: "km" },
  movingS: { label: "Moving time", kind: "duration", unit: "" },
  paceS: { label: "Avg pace", kind: "pace", unit: "/km" },
  bestPaceS: { label: "Best pace", kind: "pace", unit: "/km" },
  gapS: { label: "GAP", kind: "pace", unit: "/km" },
  avgHr: { label: "Avg HR", kind: "hr", unit: "bpm" },
  maxHr: { label: "Max HR", kind: "hr", unit: "bpm" },
  avgCadence: { label: "Cadence", kind: "number", unit: "spm" },
  maxCadence: { label: "Max cadence", kind: "number", unit: "spm" },
  elevGainM: { label: "Ascent", kind: "number", unit: "m" },
  elevLossM: { label: "Descent", kind: "number", unit: "m" },
  avgPowerW: { label: "Power", kind: "number", unit: "W" },
  maxPowerW: { label: "Max power", kind: "number", unit: "W" },
  strideM: { label: "Stride length", kind: "number", unit: "m" },
  verticalRatio: { label: "Vertical ratio", kind: "percent", unit: "%" },
  verticalOscillationCm: { label: "Vertical oscillation", kind: "number", unit: "cm" },
  gctMs: { label: "Ground contact time", kind: "number", unit: "ms" },
  steps: { label: "Steps", kind: "number", unit: "steps" },
  bodyBatteryDelta: { label: "Body battery", kind: "number", unit: "" },
  trainingLoad: { label: "Training load", kind: "number", unit: "" },
  ef: { label: "Efficiency factor", kind: "number", unit: "" },
  restDays: { label: "Rest days", kind: "number", unit: "days" },
};

// One y field against x. `trend` is a 10-point trailing mean, only when x is `day`.
export type ScatterSeries = {
  field: RunFieldKey;
  points: [x: number, y: number, id: number][];
  fit: LinearFit | null;
  trend: [number, number][] | null;
};

// `runs` names every run that has a point, for the tooltip.
export type ScatterData = {
  x: RunFieldKey;
  series: ScatterSeries[];
  runs: Record<number, { date: string; name: string | null }>;
};

// Percentile levels of the distribution cards, highest first like the sheet.
export const PERCENTILES = [0.98, 0.9, 0.8, 0.7, 0.5, 0.25, 0.1, 0.05, 0.02];

// Counts of values in [from, to).
export type Bin = { from: number; to: number; count: number };

// Fixed bands for the days between two runs: a band holds the days up to and including `max`. The bars of the
// days-between-runs chart take their color from the band.
export const REST_BANDS = [
  { max: 1, label: "1 day" },
  { max: 3, label: "2–3 days" },
  { max: 7, label: "4–7 days" },
  { max: Infinity, label: "Over 7 days" },
];

export const restBand = (days: number): number => REST_BANDS.findIndex((band) => days <= band.max);

// `rest` has one point per run that has a previous run: the days since it, its expanding mean and a fit
// over the run index. Percentile values are SI (s/km for pace, m for distance).
export type RunDistribution = {
  distanceKm: Bin[];
  pacePercentiles: { p: number; value: number | null }[];
  distancePercentiles: { p: number; value: number | null }[];
  rest: { dates: string[]; days: number[]; mean: (number | null)[]; fit: LinearFit | null };
};

// The summary table's rows, in the order of the owner's sheet, then the extras the sheet lacks.
export const STAT_FIELDS: RunFieldKey[] = [
  "distanceM",
  "movingS",
  "avgHr",
  "maxHr",
  "avgCadence",
  "maxCadence",
  "paceS",
  "bestPaceS",
  "elevGainM",
  "elevLossM",
  "strideM",
  "verticalRatio",
  "verticalOscillationCm",
  "gctMs",
  "avgPowerW",
  "maxPowerW",
  "steps",
  "bodyBatteryDelta",
  "restDays",
  "gapS",
  "ef",
  "trainingLoad",
];

// `sum` is set only for the totals (distance, time, ascent, descent, steps). `min` and `max` are over the runs
// that have the field, so for pace they are the fastest and slowest run while the mean is distance over time.
export type StatRow = {
  field: RunFieldKey;
  sum: number | null;
  mean: number | null;
  stdev: number | null;
  min: number | null;
  max: number | null;
};

// Weekly series on the Monday weeks in `weeks`, all the same length. `km`, `longestKm`, `share` and the intensity
// shares (0..1, all 0 in a week without zone data) follow the run filters. `ramp` (CTL change over the week, all
// sports) and `vdot` (from the best efforts) cover the whole athlete; both are null before there is data.
export type RunStandards = {
  weeks: string[];
  km: number[];
  longestKm: number[];
  share: (number | null)[];
  low: number[];
  moderate: number[];
  high: number[];
  ramp: (number | null)[];
  vdot: (number | null)[];
};

export type RunAnalysis = {
  from: string;
  to: string;
  count: number;
  volume: RunVolume;
  distribution: RunDistribution;
  stats: StatRow[];
  standards: RunStandards;
};

export type ProgressKpiKey = "kmPerWeek" | "longRunKm" | "ef" | "pace" | "avgHr" | "vdot";

// One key metric before the plan (the 28 days up to its start) and now (the latest 28 days of the plan).
// A null is a window without data; `better` says which direction is an improvement. Units: kmPerWeek km/week,
// longRunKm km, ef m/min per bpm, avgHr bpm, pace s/km, vdot VDOT points.
export type ProgressKpi = { key: ProgressKpiKey; start: number | null; now: number | null; better: "up" | "down" };

// The days a window covers and the runs in it (`easyRuns` of them labelled Aerobic base or Recovery). `days` is 0
// for a window that does not exist, such as the plan's latest days before it starts.
export type ProgressWindow = { from: string; to: string; days: number; runs: number; easyRuns: number };

// `from` and `to` are the span the two windows cover: `windowDays` before the plan to the end of the now window.
// `started` is false while today is before the plan's first day.
export type PlanProgress = {
  from: string;
  to: string;
  started: boolean;
  windowDays: number;
  startWindow: ProgressWindow;
  nowWindow: ProgressWindow;
  kpis: ProgressKpi[];
};
