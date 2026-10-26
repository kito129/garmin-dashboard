import { valueDomain } from "../color";
import type { Streams } from "../fit/parse";

// Records further apart than this are an auto-pause, not movement.
const MAX_GAP_S = 10;
// Altitude must move this much before it counts, so barometer noise doesn't inflate the gain.
const ELEVATION_HYSTERESIS_M = 2;

export type Split = {
  index: number;
  // Absolute distance (same axis as `streams.dist`) at the first and last sample of the split.
  // Splits are contiguous: each one starts where the previous one ended.
  startM: number;
  endM: number;
  distanceM: number;
  durationS: number;
  avgSpeedMps: number | null;
  avgHr: number | null;
  avgPower: number | null;
  avgCadence: number | null;
  elevGainM: number;
  elevLossM: number;
  partial: boolean;
};

const stepOf = (t: number[], i: number) => {
  const dt = t[i] - t[i - 1];
  return dt > 0 && dt <= MAX_GAP_S ? dt : 0;
};

// Cumulative moving time per sample: wall-clock time with auto-pauses removed.
export function movingTime(streams: Streams): number[] {
  const out = new Array<number>(streams.t.length);
  let total = 0;
  for (let i = 0; i < streams.t.length; i++) {
    if (i > 0) total += stepOf(streams.t, i);
    out[i] = total;
  }
  return out;
}

type Acc = { dist: number; time: number; hr: [number, number]; power: [number, number]; cadence: [number, number] };
const emptyAcc = (): Acc => ({ dist: 0, time: 0, hr: [0, 0], power: [0, 0], cadence: [0, 0] });

function addWeighted(slot: [number, number], value: number | null | undefined, weight: number) {
  if (value === null || value === undefined || weight <= 0) return;
  slot[0] += value * weight;
  slot[1] += weight;
}

const avg = ([sum, weight]: [number, number]) => (weight > 0 ? sum / weight : null);

export function computeSplits(streams: Streams, every: number): Split[] {
  const { t, dist, alt } = streams;
  if (!dist || t.length < 2) return [];

  const splits: Split[] = [];
  let acc = emptyAcc();
  let gain = 0;
  let loss = 0;
  let current = 0;
  const startDist = dist.find((d) => d !== null) ?? 0;
  let lastDist = startDist;
  let splitStartM = startDist;
  let refAlt = alt?.find((a) => a !== null) ?? null;

  const close = (partial: boolean) => {
    if (acc.dist <= 0 && acc.time <= 0) return;
    splits.push({
      index: current + 1,
      startM: splitStartM,
      endM: lastDist,
      distanceM: acc.dist,
      durationS: acc.time,
      avgSpeedMps: acc.time > 0 ? acc.dist / acc.time : null,
      avgHr: avg(acc.hr),
      avgPower: avg(acc.power),
      avgCadence: avg(acc.cadence),
      elevGainM: gain,
      elevLossM: loss,
      partial,
    });
  };

  for (let i = 1; i < t.length; i++) {
    const d = dist[i];
    if (d === null) continue;
    const dt = stepOf(t, i);

    acc.dist += Math.max(0, d - lastDist);
    acc.time += dt;
    addWeighted(acc.hr, streams.hr?.[i], dt);
    addWeighted(acc.power, streams.power?.[i], dt);
    addWeighted(acc.cadence, streams.cadence?.[i], dt);

    const a = alt?.[i];
    if (a !== null && a !== undefined && refAlt !== null) {
      if (a - refAlt >= ELEVATION_HYSTERESIS_M) {
        gain += a - refAlt;
        refAlt = a;
      } else if (refAlt - a >= ELEVATION_HYSTERESIS_M) {
        loss += refAlt - a;
        refAlt = a;
      }
    }
    lastDist = d;

    if (d - startDist >= every * (current + 1)) {
      close(false);
      current++;
      splitStartM = lastDist;
      acc = emptyAcc();
      gain = 0;
      loss = 0;
    }
  }
  close(true);
  // Drop a trailing fragment too short to mean anything (GPS jitter after stopping).
  return splits.filter((s) => !s.partial || s.distanceM >= every * 0.05);
}

// Distance over time of the full splits; a partial last split would skew the average.
export function averageSpeedMps(splits: Split[]): number | null {
  const full = splits.filter((s) => !s.partial);
  const time = full.reduce((t, s) => t + s.durationS, 0);
  return time ? full.reduce((d, s) => d + s.distanceM, 0) / time : null;
}

// Range of average heart rates the split colors are scaled over, at least 8 bpm wide.
export const hrDomain = (splits: Split[]) =>
  valueDomain(
    splits.map((s) => s.avgHr),
    8,
  );

// Positions come from charts in km, so a boundary can be off by a float rounding (far below a mm).
const BOUNDARY_TOLERANCE_M = 1e-6;

// Index of the split under a position on the distance axis (for hover lookups), or -1. A shared
// boundary belongs to the later split; the end of the last split is inclusive.
export function splitIndexAtKm(splits: Split[], km: number): number {
  const m = km * 1000;
  const index = splits.findIndex((s) => m >= s.startM - BOUNDARY_TOLERANCE_M && m < s.endM - BOUNDARY_TOLERANCE_M);
  const last = splits.at(-1);
  return index === -1 && last && Math.abs(m - last.endM) <= BOUNDARY_TOLERANCE_M ? splits.length - 1 : index;
}
