import type {
  AnalysisParams,
  MonthCurve,
  RawRun,
  RunBars,
  RunVolume,
  YearTotal,
  GoalProgress,
} from "../contract/analysis";
import { addDays, addMonths, daysBetween } from "../dates";
import { countByMonth, countByWeekday, volumeByPeriod } from "../metrics/load";
import { cumulative, trailingMean } from "../metrics/series";
import { filterRuns } from "./runs";

const km = (r: RawRun) => (r.distanceM ?? 0) / 1000;
const monthStart = (date: string) => `${date.slice(0, 7)}-01`;

// Runs per calendar month, km per month, both with a 3-month trailing mean (Excel AVERAGE of the last three).
function monthsData(inRange: RawRun[], from: string, to: string): RunVolume["months"] {
  const { periods, bySport } = volumeByPeriod(inRange, "month", "distance", from, to);
  const kmByMonth = bySport.get("running") ?? new Array<number>(periods.length).fill(0);
  const counts = countByMonth(inRange, from, to);
  const count = counts.map((c) => c.count);
  return {
    months: periods,
    km: kmByMonth,
    kmTrend: trailingMean(kmByMonth, 3),
    count,
    countTrend: trailingMean(count, 3),
    partial: counts.map((c) => c.partial),
  };
}

// Km cumulated by day of month for the 12 months ending at `to`, whatever the range. `average[d]` is the
// mean over the months that have a value at day d.
export function monthCurves(runs: RawRun[], to: string): { curves: MonthCurve[]; average: (number | null)[] } {
  const last = monthStart(to);
  const curves: MonthCurve[] = [];
  for (let i = 11; i >= 0; i--) {
    const month = addMonths(last, -i);
    const daily = new Array<number>(31).fill(0);
    for (const r of runs) {
      if (r.startLocal.slice(0, 7) === month.slice(0, 7)) daily[Number(r.startLocal.slice(8, 10)) - 1] += km(r);
    }
    const total = cumulative(daily);
    const length = daysBetween(month, addMonths(month, 1));
    curves.push({
      month,
      km: total.map((v, d) => (d < length && addDays(month, d) <= to ? v : null)),
    });
  }
  const average = Array.from({ length: 31 }, (_, d) => {
    const values = curves.map((c) => c.km[d]).filter((v): v is number => v !== null);
    return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  });
  return { curves, average };
}

function runBars(inRange: RawRun[]): RunBars {
  const kms = inRange.map(km);
  return {
    dates: inRange.map((r) => r.startLocal.slice(0, 10)),
    ids: inRange.map((r) => r.id),
    km: kms,
    kmTrend: trailingMean(kms, 10),
    cumulativeKm: cumulative(kms),
  };
}

function yearTotals(all: RawRun[]): YearTotal[] {
  const byYear = new Map<number, { km: number; count: number }>();
  for (const r of all) {
    const year = Number(r.startLocal.slice(0, 4));
    const total = byYear.get(year) ?? { km: 0, count: 0 };
    total.km += km(r);
    total.count++;
    byYear.set(year, total);
  }
  return [...byYear.entries()]
    .sort(([a], [b]) => a - b)
    .map(([year, t]) => ({ year, km: t.km, count: t.count, avgKm: t.km / t.count }));
}

// Km so far in the year of `to` (up to and including `to`) against the goal. `expectedShare` is the part of
// the year gone by, counting the day of `to`; `projectedKm` is the year's total at the current pace.
function goalProgress(all: RawRun[], to: string, goalKm: number): GoalProgress {
  const year = Number(to.slice(0, 4));
  const done = all
    .filter((r) => r.startLocal.startsWith(`${year}-`) && r.startLocal <= `${to} 23:59:59`)
    .reduce((sum, r) => sum + km(r), 0);
  const yearStart = `${year}-01-01`;
  const expectedShare = (daysBetween(yearStart, to) + 1) / daysBetween(yearStart, `${year + 1}-01-01`);
  return { year, goalKm, km: done, share: done / goalKm, expectedShare, projectedKm: done / expectedShare };
}

// `years` and `goal` read the whole history; everything else the filtered runs from `from` to `to`.
export function volumeData(
  all: RawRun[],
  p: { run: AnalysisParams["run"]; from: string; to: string; goalKm: number | null },
): RunVolume {
  const runs = filterRuns(all, p.run);
  const inRange = runs.filter((r) => r.startLocal >= p.from && r.startLocal <= `${p.to} 23:59:59`);
  return {
    months: monthsData(inRange, p.from, p.to),
    curves: monthCurves(runs, p.to),
    runs: runBars(inRange),
    weekdays: countByWeekday(inRange),
    years: yearTotals(all),
    goal: p.goalKm === null ? null : goalProgress(all, p.to, p.goalKm),
  };
}
