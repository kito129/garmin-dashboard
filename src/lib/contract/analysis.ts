import type { Sport } from "../metrics/sport";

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
