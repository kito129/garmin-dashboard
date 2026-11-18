import type { TrendsData, TrendsParams } from "../contract/training";
import { getDb, type Db } from "../db";
import { workoutFrequency } from "../metrics/frequency";
import { calendarLoads, trainingLoadSeries, volumeByPeriod } from "../metrics/load";
import { rangeStart } from "../metrics/range";
import { filterBySport, sportsIn } from "../metrics/sport";
import { listActivities } from "./activities";

// Without `from`, the range starts at the earliest activity (a year back when there is none).
export function trendsData(params: TrendsParams, db: Db = getDb()): TrendsData {
  const { to, sport, period, metric } = params;
  const all = listActivities(db);
  const from = params.from ?? rangeStart("all", all, to);
  const scoped = filterBySport(
    all.filter((a) => a.startLocal >= from),
    sport,
  );
  const { periods, bySport } = volumeByPeriod(scoped, period, metric, from, to);
  return {
    from,
    to,
    sports: sportsIn(all),
    volume: { periods, bySport: Object.fromEntries(bySport), count: scoped.length },
    // Over the whole history so fitness and fatigue start warmed up at `from`.
    load: trainingLoadSeries(all, to).filter((d) => d.date >= from),
    calendar: calendarLoads(scoped, from),
    frequency: workoutFrequency(scoped, from, to),
  };
}
