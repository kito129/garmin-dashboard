import {
  PERCENTILES,
  RUN_FIELD_KEYS,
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

// Histogram, percentiles and the gaps between runs, over the runs in the range. `restDays` was measured
// before the range cut, so the first run in range keeps its gap to the run before it.
export function distributionData(rows: RunRow[]): RunDistribution {
  const gaps = rows.filter((r) => r.restDays !== null);
  const days = gaps.map((r) => r.restDays as number);
  return {
    distanceKm: histogram(
      present(rows, "distanceM").map((m) => m / 1000),
      2,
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

// Sum, mean and sample stdev of every field but the date, over the runs in the range. Mean pace is total
// distance over total time (like the sheet's overall pace), not the mean of the paces.
export function runStats(rows: RunRow[]): StatRow[] {
  return RUN_FIELD_KEYS.filter((field) => field !== "day").map((field) => {
    const values = present(rows, field);
    return {
      field,
      sum: TOTALS.includes(field) && values.length ? values.reduce((a, b) => a + b, 0) : null,
      mean: field === "paceS" ? meanPace(rows) : mean(values),
      stdev: stdev(values),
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
