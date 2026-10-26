export type AxisRange = { min: number; max: number; interval: number };

const NICE = [1, 2, 2.5, 5];
const PACE_STEPS = [5, 10, 15, 20, 30, 60, 120, 300, 600, 900, 1800];

export function niceStep(span: number, ticks: number, pace: boolean): number {
  const raw = span / ticks;
  if (pace) return PACE_STEPS.find((s) => s >= raw) ?? 3600;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  return (NICE.find((m) => m * magnitude >= raw) ?? 10) * magnitude;
}

// Axis range covering lo..hi, rounded to a clean step so tick labels are round numbers.
export function niceRange(lo: number, hi: number, pace = false): AxisRange {
  const interval = niceStep(Math.max(hi - lo, 1), 3, pace);
  const min = Math.floor(lo / interval) * interval;
  const max = Math.ceil(hi / interval) * interval;
  return max > min ? { min, max, interval } : { min: min - interval, max: max + interval, interval };
}

// The same, over the true minimum and maximum of the values (nulls skipped). For data where the
// extreme is the point, like a personal best; null when there is nothing to fit.
export function fitRange(values: (number | null)[], pace = false): AxisRange | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of values) {
    if (v === null) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return lo <= hi ? niceRange(lo, hi, pace) : null;
}
