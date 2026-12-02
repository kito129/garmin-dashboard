// Small statistics shared by the training modules. Both return null for no values, so a caller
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
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  let ssRes = 0;
  for (const [x, y] of points) ssRes += (y - (intercept + slope * x)) ** 2;
  return { slope, intercept, r2: syy === 0 ? 1 : 1 - ssRes / syy };
}
