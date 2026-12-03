import type { Bin } from "../contract/analysis";

// Small statistics shared by the training modules. They return null for no values, so a caller
// chooses what "nothing" means (0, a default, no signal).

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function mean(values: number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

export type LinearFit = { slope: number; intercept: number; r2: number };

// Least-squares line through the points, like numpy `polyfit(x, y, 1)`, with r² = 1 - SSres / SStot.
// A flat line fits perfectly (r² 1). Null with fewer than 2 distinct x values.
export function linearFit(points: [number, number][]): LinearFit | null {
  // Compare the values themselves: the mean of equal floats such as 0.1 can differ in the last bit.
  if (!points.length || points.every(([x]) => x === points[0][0])) return null;
  const mx = mean(points.map(([x]) => x));
  const my = mean(points.map(([, y]) => y));
  if (mx === null || my === null) return null;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (const [x, y] of points) {
    sxx += (x - mx) ** 2;
    sxy += (x - mx) * (y - my);
    syy += (y - my) ** 2;
  }
  if (sxx === 0) return null;
  const flat = points.every(([, y]) => y === points[0][1]);
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  let ssRes = 0;
  for (const [x, y] of points) ssRes += (y - (intercept + slope * x)) ** 2;
  return { slope, intercept, r2: flat ? 1 : 1 - ssRes / syy };
}

// Sample standard deviation (n - 1), like numpy `std(ddof=1)` and Excel `STDEV.S`. Null below 2 values.
export function stdev(values: number[]): number | null {
  if (values.length < 2) return null;
  const m = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(values.reduce((a, v) => a + (v - m) ** 2, 0) / (values.length - 1));
}

// Linear interpolation between the closest ranks, like numpy `quantile(method="linear")` and Excel
// `PERCENTILE.INC`: the value at rank p * (n - 1) of the sorted values. `p` is 0..1.
export function quantile(values: number[], p: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = p * (sorted.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (rank - lo);
}

// Counts per bin of `width`, [from, to), like numpy `histogram` with edges from floor(min / width) * width.
// Empty bins in between are kept. No values, no bins.
export function histogram(values: number[], width: number): Bin[] {
  if (!values.length) return [];
  const first = Math.floor(Math.min(...values) / width);
  const last = Math.floor(Math.max(...values) / width);
  const bins: Bin[] = [];
  for (let i = first; i <= last; i++) bins.push({ from: i * width, to: (i + 1) * width, count: 0 });
  for (const v of values) bins[Math.floor(v / width) - first].count++;
  return bins;
}
