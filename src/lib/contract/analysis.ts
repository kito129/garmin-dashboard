import type { Sport } from "../metrics/sport";

export const RUN_FILTERS = ["all", "road", "trail"] as const;
export type RunFilter = (typeof RUN_FILTERS)[number];

export type AnalysisParams = { from?: string; to: string; run: RunFilter };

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
