type Series = (number | null)[];

// Centered moving average that skips gaps; a sample with no neighbors stays null.
export function rollingMean(values: Series, window: number): Series {
  if (window <= 1) return values;
  const half = Math.floor(window / 2);
  const out: Series = new Array(values.length);
  let sum = 0;
  let count = 0;
  // Sliding window over [i - half, i + half].
  for (let i = -half; i < values.length; i++) {
    const enter = values[i + half];
    if (i + half < values.length && enter !== null && enter !== undefined) {
      sum += enter;
      count++;
    }
    const leave = values[i - half - 1];
    if (i - half - 1 >= 0 && leave !== null && leave !== undefined) {
      sum -= leave;
      count--;
    }
    if (i >= 0) out[i] = values[i] === null || count === 0 ? null : sum / count;
  }
  return out;
}

// Mean of the last `window` non-null values up to each index. Trailing, not centered,
// like the Excel moving averages it has to match; sits next to rollingMean for that reason.
export function trailingMean(values: Series, window: number): Series {
  const out: Series = new Array(values.length);
  const recent: number[] = [];
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v !== null && v !== undefined) {
      recent.push(v);
      sum += v;
      if (recent.length > window) sum -= recent.shift() ?? 0;
    }
    out[i] = recent.length ? sum / recent.length : null;
  }
  return out;
}

// Running total; a null adds nothing.
export function cumulative(values: Series): number[] {
  const out: number[] = new Array(values.length);
  let total = 0;
  for (let i = 0; i < values.length; i++) {
    total += values[i] ?? 0;
    out[i] = total;
  }
  return out;
}

// Index of the last x <= target in an ascending array (for hover lookups).
export function nearestIndex(xs: number[], target: number): number {
  let lo = 0;
  let hi = xs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (xs[mid] <= target) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
