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
    // Pace and speed over a stretch are its distance over its moving time, not the mean of the smoothed
    // samples, which would also count the time spent standing still.
    let avg: number | null = null;
    if (metric.key === "pace") avg = distanceM > 0 && movingS > 0 ? (movingS / distanceM) * 1000 : null;
    else if (metric.key === "speed") avg = distanceM > 0 && movingS > 0 ? (distanceM / movingS) * 3.6 : null;
    else if (samples.length) avg = samples.reduce((sum, v) => sum + v, 0) / samples.length;
    // A loop, not Math.max(...samples): a spread of a long activity overflows the call stack.
    let max: number | null = null;
    for (const v of samples) if (max === null || (metric.inverse ? v < max : v > max)) max = v;
    metrics[metric.key] = { avg, max };
  }

  return { distanceM, movingS, elevationGainM, metrics };
}
