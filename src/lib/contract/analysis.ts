import type { LinearFit } from "../metrics/stats";
import type { Sport } from "../metrics/sport";

export type { LinearFit };

export const RUN_FILTERS = ["all", "road", "trail"] as const;
export type RunFilter = (typeof RUN_FILTERS)[number];

// Runs under this distance, such as warm-ups, are left out when `excludeShort` is set.
export const SHORT_RUN_M = 2000;

export type AnalysisParams = { from?: string; to: string; run: RunFilter; excludeShort: boolean };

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

export type RunAnalysis = { from: string; to: string; count: number; volume: RunVolume };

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

export const RUN_FIELD_META: Record<RunFieldKey, { label: string; kind: RunFieldKind }> = {
  day: { label: "Date", kind: "date" },
  distanceM: { label: "Distance", kind: "km" },
  movingS: { label: "Moving time", kind: "duration" },
  paceS: { label: "Avg pace", kind: "pace" },
  bestPaceS: { label: "Best pace", kind: "pace" },
  gapS: { label: "GAP", kind: "pace" },
  avgHr: { label: "Avg HR", kind: "hr" },
  maxHr: { label: "Max HR", kind: "hr" },
  avgCadence: { label: "Cadence", kind: "number" },
  maxCadence: { label: "Max cadence", kind: "number" },
  elevGainM: { label: "Ascent", kind: "number" },
  elevLossM: { label: "Descent", kind: "number" },
  avgPowerW: { label: "Power", kind: "number" },
  maxPowerW: { label: "Max power", kind: "number" },
  strideM: { label: "Stride length", kind: "number" },
  verticalRatio: { label: "Vertical ratio", kind: "percent" },
  verticalOscillationCm: { label: "Vertical oscillation", kind: "number" },
  gctMs: { label: "Ground contact time", kind: "number" },
  steps: { label: "Steps", kind: "number" },
  bodyBatteryDelta: { label: "Body battery", kind: "number" },
  trainingLoad: { label: "Training load", kind: "number" },
  ef: { label: "Efficiency factor", kind: "number" },
  restDays: { label: "Rest days", kind: "number" },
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
