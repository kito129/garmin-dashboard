import type { Effort, EffortSeries, EffortWindow } from "../metrics/best-efforts";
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

// The query of GET /api/activities/best-efforts. Without `from` the window starts at the earliest run.
export type BestEffortsParams = { from?: string; to: string };

// A record over one distance, with the run that holds it; `best` is null when no run has the distance.
export type PersonalBest = {
  key: Effort["key"];
  label: string;
  meters: number;
  seconds: number | null;
  best: { id: number; startLocal: string } | null;
};

// Running best efforts: one series per distance with dots or a carry-in in the window, and the records
// over every run whatever the window.
export type BestEffortsData = {
  window: EffortWindow;
  rows: { effort: Effort; series: EffortSeries }[];
  bests: PersonalBest[];
};
