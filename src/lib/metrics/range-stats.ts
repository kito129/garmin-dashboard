import type { Streams } from "../fit/parse";
import type { Sport } from "./sport";
import { elevationStep, movingTime } from "./splits";
import { recordedMetrics, type MetricKey } from "./stream-metrics";

export type RangeStats = {
  distanceM: number;
  movingS: number;
  elevationGainM: number;
  metrics: Partial<Record<MetricKey, { avg: number | null; max: number | null }>>;
};

// The numbers for the samples from `start` to `end` inclusive (the chart's zoom window), or null when
// the range holds fewer than two samples. For a metric where lower is better (pace) `max` is the lowest value.
export function rangeStats(streams: Streams, sport: Sport, start: number, end: number): RangeStats | null {
  const first = Math.max(0, start);
  const last = Math.min(streams.t.length - 1, end);
  if (last <= first) return null;

  const inRange = <T>(values: (T | null | undefined)[] | undefined) =>
    (values ?? []).slice(first, last + 1).filter((v): v is T => v !== null && v !== undefined);

  const dists = inRange(streams.dist);
  const distanceM = dists.length ? dists[dists.length - 1] - dists[0] : 0;
  const moving = movingTime(streams);
  const movingS = moving[last] - moving[first];

  let elevationGainM = 0;
  let ref: number | null = inRange(streams.alt)[0] ?? null;
  for (let i = first + 1; i <= last; i++) {
    const step = elevationStep(ref, streams.alt?.[i]);
    ref = step.ref;
    elevationGainM += step.gain;
  }

  const metrics: RangeStats["metrics"] = {};
  for (const { metric, values } of recordedMetrics(streams, sport)) {
    if (metric.key === "alt") continue;
    const samples = inRange(values);
    // Pace over a stretch is its distance over its time, not the mean of the smoothed samples.
    const mean = samples.length ? samples.reduce((sum, v) => sum + v, 0) / samples.length : null;
    const avg = metric.key === "pace" ? (distanceM > 0 && movingS > 0 ? (movingS / distanceM) * 1000 : null) : mean;
    const best = metric.inverse ? Math.min(...samples) : Math.max(...samples);
    metrics[metric.key] = { avg, max: samples.length ? best : null };
  }

  return { distanceM, movingS, elevationGainM, metrics };
}
