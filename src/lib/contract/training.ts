import type { CountBar } from "../metrics/frequency";
import type { LoadDay, Period, VolumeMetric } from "../metrics/load";
import type { Sport, SportFilter } from "../metrics/sport";
import type { ActivityRow } from "./activities";

// An activity with the summary fields the training calculations need (no raw JSON, no streams).
export type TrainingActivity = ActivityRow & {
  gapMps: number | null;
  teLabel: string | null;
  best5k: number | null;
  best10k: number | null;
  bestHalf: number | null;
  bestMarathon: number | null;
  // Seconds in heart-rate zones 1-5, as Garmin summarises them.
  zoneS: number[] | null;
};

export type WatchZones = {
  hrBounds: number[]; // zone floors and the top: [z1 low, z2 low, …, z5 high]
  maxHr: number | null;
  thresholdHr: number | null;
  restingHr: number | null;
  ftpW: number | null;
};

// The query of GET /api/training/trends. Without `from` the range starts at the earliest activity.
export type TrendsParams = { from?: string; to: string; sport: SportFilter; period: Period; metric: VolumeMetric };

// Totals per period (week or month start) and sport; `count` is the number of activities behind them.
export type VolumeData = { periods: string[]; bySport: Partial<Record<Sport, number[]>>; count: number };

// Training load per day ("YYYY-MM-DD", load) and the top of the colour scale.
export type CalendarData = { days: [string, number][]; max: number };

// The Trends page: volume, calendar and frequency follow the range and sport; load (fitness, fatigue,
// form) covers every sport and warms up on the whole history; sports lists every sport ever recorded.
export type TrendsData = {
  from: string;
  to: string;
  sports: Sport[];
  volume: VolumeData;
  load: LoadDay[];
  calendar: CalendarData;
  frequency: { weekdays: CountBar[]; months: CountBar[] };
};
