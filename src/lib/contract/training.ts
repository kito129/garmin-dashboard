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
