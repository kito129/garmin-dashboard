import {
  PERCENTILES,
  STAT_FIELDS,
  type RunDistribution,
  type RunFieldKey,
  type RunRow,
  type StatRow,
} from "../contract/analysis";
import { histogram, linearFit, mean, quantile, stdev } from "../metrics/stats";
import { trailingMean } from "../metrics/series";
import { paceSeconds } from "../metrics/units";

const present = (rows: RunRow[], field: RunFieldKey): number[] =>
  rows.map((r) => r[field]).filter((v): v is number => typeof v === "number");

const percentiles = (values: number[]) => PERCENTILES.map((p) => ({ p, value: quantile(values, p) }));

// Histogram (bins of `binKm`), percentiles and the gaps between runs, over the runs in the range. `restDays` was measured
// before the range cut, so the first run in range keeps its gap to the run before it.
export function distributionData(rows: RunRow[], binKm = 2): RunDistribution {
  const gaps = rows.filter((r) => r.restDays !== null);
  const days = gaps.map((r) => r.restDays as number);
  return {
    distanceKm: histogram(
      present(rows, "distanceM").map((m) => m / 1000),
      binKm,
    ),
    pacePercentiles: percentiles(present(rows, "paceS")),
    distancePercentiles: percentiles(present(rows, "distanceM")),
    rest: {
      dates: gaps.map((r) => r.startLocal.slice(0, 10)),
      days,
      mean: trailingMean(days, days.length),
      fit: linearFit(days.map((d, i) => [i, d])),
    },
  };
}

const TOTALS: RunFieldKey[] = ["distanceM", "movingS", "elevGainM", "elevLossM", "steps"];

// Sum, mean, sample stdev, min and max of each of `STAT_FIELDS`, over the runs in the range. Mean pace is total
// distance over total time (like the sheet's overall pace), not the mean of the paces.
export function runStats(rows: RunRow[]): StatRow[] {
  return STAT_FIELDS.map((field) => {
    const values = present(rows, field);
    return {
      field,
      sum: TOTALS.includes(field) && values.length ? values.reduce((a, b) => a + b, 0) : null,
      mean: field === "paceS" ? meanPace(rows) : mean(values),
      stdev: stdev(values),
      min: values.length ? Math.min(...values) : null,
      max: values.length ? Math.max(...values) : null,
    };
  });
}

function meanPace(rows: RunRow[]): number | null {
  let distance = 0;
  let moving = 0;
  for (const r of rows) {
    if (typeof r.distanceM !== "number" || typeof r.movingS !== "number") continue;
    distance += r.distanceM;
    moving += r.movingS;
  }
  return moving > 0 ? paceSeconds(distance / moving) : null;
}
