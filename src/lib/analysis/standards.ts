import type { RunRow } from "../contract/analysis";
import { addDays } from "../dates";
import { type LoadDay, periodStart } from "../metrics/load";
import { zoneShares } from "../training/intensity";

// The Monday of each week from the week of `from` through `to`; every weekly series shares this list.
export function weekStarts(from: string, to: string): string[] {
  const weeks: string[] = [];
  for (let week = periodStart(from, "week"); week <= to; week = addDays(week, 7)) weeks.push(week);
  return weeks;
}

// Index of the week a run falls in, or -1 outside the list.
const weekIndex = (weeks: string[], startLocal: string) => weeks.indexOf(periodStart(startLocal, "week"));

// Km per week, the longest run of the week and its share of the week's km (null in a week without runs).
export function longRunsByWeek(
  rows: RunRow[],
  from: string,
  to: string,
): { weeks: string[]; km: number[]; longestKm: number[]; share: (number | null)[] } {
  const weeks = weekStarts(from, to);
  const km = new Array<number>(weeks.length).fill(0);
  const longestKm = new Array<number>(weeks.length).fill(0);
  for (const r of rows) {
    const i = weekIndex(weeks, r.startLocal);
    if (i < 0) continue;
    const d = (r.distanceM ?? 0) / 1000;
    km[i] += d;
    longestKm[i] = Math.max(longestKm[i], d);
  }
  return { weeks, km, longestKm, share: km.map((k, i) => (k > 0 ? longestKm[i] / k : null)) };
}

// Low, moderate and high share of the week's heart-rate zone time (zones 1-2, 3, 4-5), 0 each without data.
export function intensityByWeek(
  rows: RunRow[],
  from: string,
  to: string,
): { weeks: string[]; low: number[]; moderate: number[]; high: number[] } {
  const weeks = weekStarts(from, to);
  const sums = weeks.map(() => [0, 0, 0, 0, 0]);
  for (const r of rows) {
    const i = weekIndex(weeks, r.startLocal);
    if (i < 0 || !r.zoneS) continue;
    r.zoneS.forEach((s, z) => {
      if (z < 5) sums[i][z] += s || 0;
    });
  }
  const shares = sums.map((sum) => zoneShares(sum) ?? { low: 0, moderate: 0, high: 0 });
  return {
    weeks,
    low: shares.map((s) => s.low),
    moderate: shares.map((s) => s.moderate),
    high: shares.map((s) => s.high),
  };
}

// CTL on each Monday minus CTL seven days before; null when either day is not in the series.
export function rampByWeek(days: LoadDay[], from: string, to: string): { weeks: string[]; ramp: (number | null)[] } {
  const ctl = new Map(days.map((d) => [d.date, d.ctl]));
  const weeks = weekStarts(from, to);
  return {
    weeks,
    ramp: weeks.map((monday) => {
      const now = ctl.get(monday);
      const before = ctl.get(addDays(monday, -7));
      return now === undefined || before === undefined ? null : now - before;
    }),
  };
}
