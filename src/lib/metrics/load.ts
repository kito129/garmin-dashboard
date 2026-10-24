import { addDays } from "../dates";
import type { Sport } from "./sport";

// Exponentially weighted averages of daily training load, as in the Performance Management
// Chart: fitness (CTL, 42 days), fatigue (ATL, 7 days) and form (TSB = yesterday's CTL - ATL).
const CTL_DAYS = 42;
const ATL_DAYS = 7;

export type LoadDay = { date: string; load: number; ctl: number; atl: number; tsb: number };

export type LoadInput = { startLocal: string; trainingLoad: number | null };

export function dailyLoads(activities: LoadInput[]): Map<string, number> {
  const byDay = new Map<string, number>();
  for (const a of activities) {
    if (!a.trainingLoad) continue;
    const date = a.startLocal.slice(0, 10);
    byDay.set(date, (byDay.get(date) ?? 0) + a.trainingLoad);
  }
  return byDay;
}

// Runs from the first day with load so the averages warm up on real history, then returns
// every day up to `to` (rest days included).
export function trainingLoadSeries(activities: LoadInput[], to: string): LoadDay[] {
  const loads = dailyLoads(activities);
  if (!loads.size) return [];
  const first = [...loads.keys()].sort()[0];
  const days: LoadDay[] = [];
  let ctl = 0;
  let atl = 0;
  for (let date = first; date <= to; date = addDays(date, 1)) {
    const load = loads.get(date) ?? 0;
    const tsb = ctl - atl;
    ctl += (load - ctl) / CTL_DAYS;
    atl += (load - atl) / ATL_DAYS;
    days.push({ date, load, ctl, atl, tsb });
  }
  return days;
}

export type ProjectedDay = LoadDay & { projected: boolean };

// Fitness, fatigue and form carried forward with the estimated load of planned sessions after
// `today`, up to `to` (a race day, say). Days after today are marked as projected.
export function projectLoadSeries(
  activities: LoadInput[],
  planned: { date: string; load: number }[],
  today: string,
  to: string,
): ProjectedDay[] {
  const future = planned.filter((p) => p.date > today && p.date <= to).map((p) => ({ startLocal: `${p.date} 12:00:00`, trainingLoad: p.load }));
  const past = activities.filter((a) => a.startLocal.slice(0, 10) <= today);
  return trainingLoadSeries([...past, ...future], to).map((d) => ({ ...d, projected: d.date > today }));
}

export type Period = "week" | "month";

// Monday-based ISO week start, or the first of the month, for a local "YYYY-MM-DD..." string.
export function periodStart(startLocal: string, period: Period): string {
  const date = startLocal.slice(0, 10);
  if (period === "month") return `${date.slice(0, 7)}-01`;
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(date, -((weekday + 6) % 7));
}

export type VolumeInput = LoadInput & {
  sport: Sport;
  distanceM: number | null;
  movingS: number | null;
  durationS: number | null;
  elevGainM: number | null;
};
export type VolumeMetric = "time" | "distance" | "load" | "elevation" | "count";

const valueOf = (a: VolumeInput, metric: VolumeMetric): number => {
  switch (metric) {
    case "time":
      return (a.movingS ?? a.durationS ?? 0) / 3600;
    case "distance":
      return (a.distanceM ?? 0) / 1000;
    case "load":
      return a.trainingLoad ?? 0;
    case "elevation":
      return a.elevGainM ?? 0;
    case "count":
      return 1;
  }
};

// Totals per period and sport, with every period between the first and `to` present (empty
// weeks are zero, not missing).
export function volumeByPeriod(
  activities: VolumeInput[],
  period: Period,
  metric: VolumeMetric,
  from: string,
  to: string,
): { periods: string[]; bySport: Map<Sport, number[]> } {
  const periods: string[] = [];
  for (let p = periodStart(from, period); p <= to; ) {
    periods.push(p);
    p = period === "week" ? addDays(p, 7) : nextMonth(p);
  }
  const index = new Map(periods.map((p, i) => [p, i]));
  const bySport = new Map<Sport, number[]>();
  for (const a of activities) {
    const i = index.get(periodStart(a.startLocal, period));
    if (i === undefined) continue;
    if (!bySport.has(a.sport)) bySport.set(a.sport, new Array(periods.length).fill(0));
    bySport.get(a.sport)![i] += valueOf(a, metric);
  }
  return { periods, bySport };
}

function nextMonth(first: string): string {
  const [y, m] = first.split("-").map(Number);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
}
