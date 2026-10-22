import { format } from "date-fns";
import { min } from "drizzle-orm";
import { garmin, unwrap } from "../garmin/client";
import type { Db } from "../db";
import { activities, healthDays } from "../db/schema";
import { getState, setState } from "./state";

export const HEALTH_KINDS = ["summary", "sleep", "hrv", "weight"] as const;
export type HealthKind = (typeof HEALTH_KINDS)[number];

type DayRow = { date: string; raw: unknown };
export type HealthFetcher = { maxDays: number; fetch: (start: string, end: string) => Promise<DayRow[]> };

// Values change during the day (steps, stress) and sleep/HRV land the next morning, so every sync
// re-reads a few days before the last one it stored.
const OVERLAP_DAYS = 3;
const DEFAULT_BACKFILL_DAYS = 365;

// Range limits per endpoint come from the API docs (1 year, 31 days); the rest are conservative.
export const garminHealthFetchers: Record<HealthKind, HealthFetcher> = {
  summary: {
    maxDays: 360,
    fetch: async (startDate, endDate) => {
      const res = await unwrap(garmin().GET("/usersummary-service/v2/dailysummaries", { params: { query: { startDate, endDate } } }));
      return (res.data ?? []).flatMap((d) => (d.calendarDate ? [{ date: d.calendarDate, raw: d }] : []));
    },
  },
  sleep: {
    maxDays: 30,
    fetch: async (startDate, endDate) => {
      const res = await unwrap(
        garmin().GET("/sleep-service/sleep/dailySleepSummariesByDate", { params: { query: { startDate, endDate } } }),
      );
      return res.flatMap((d) => (d.calendarDate ? [{ date: d.calendarDate, raw: d }] : []));
    },
  },
  hrv: {
    maxDays: 30,
    fetch: async (fromDate, toDate) => {
      const res = await unwrap(garmin().GET("/hrv-service/hrv/daily/{fromDate}/{toDate}", { params: { path: { fromDate, toDate } } }));
      return (res.hrvSummaries ?? []).flatMap((d) => (d.calendarDate ? [{ date: d.calendarDate, raw: d }] : []));
    },
  },
  weight: {
    maxDays: 90,
    fetch: async (startDate, endDate) => {
      const res = await unwrap(
        garmin().GET("/weight-service/weight/range/{startDate}/{endDate}", { params: { path: { startDate, endDate } } }),
      );
      return (res.dailyWeightSummaries ?? []).flatMap((d) => (d.summaryDate ? [{ date: d.summaryDate, raw: d }] : []));
    },
  },
};

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Inclusive [start, end] windows of at most `maxDays` days.
export function dateChunks(start: string, end: string, maxDays: number): [string, string][] {
  const chunks: [string, string][] = [];
  for (let from = start; from <= end; from = addDays(from, maxDays)) {
    const to = addDays(from, maxDays - 1);
    chunks.push([from, to < end ? to : end]);
  }
  return chunks;
}

// Without history, start a week before the first synced activity (or a year back).
function backfillStart(db: Db, today: string): string {
  const first = db.select({ start: min(activities.startLocal) }).from(activities).get()?.start;
  return first ? addDays(first.slice(0, 10), -7) : addDays(today, -DEFAULT_BACKFILL_DAYS);
}

export type HealthSyncResult = Record<HealthKind, number>;

export async function syncHealth(
  db: Db,
  options: { fetchers?: Record<HealthKind, HealthFetcher>; today?: string; full?: boolean } = {},
): Promise<HealthSyncResult> {
  const fetchers = options.fetchers ?? garminHealthFetchers;
  const today = options.today ?? format(new Date(), "yyyy-MM-dd");
  const result = {} as HealthSyncResult;

  for (const kind of HEALTH_KINDS) {
    const stateKey = `health_${kind}_through`;
    const through = options.full ? null : getState(db, stateKey);
    const start = through ? addDays(through, -OVERLAP_DAYS) : backfillStart(db, today);
    const { maxDays, fetch } = fetchers[kind];
    const syncedAt = Date.now();

    let count = 0;
    for (const [from, to] of dateChunks(start, today, maxDays)) {
      const rows = await fetch(from, to);
      db.transaction((tx) => {
        for (const row of rows) {
          tx.insert(healthDays)
            .values({ kind, date: row.date, raw: row.raw, syncedAt })
            .onConflictDoUpdate({ target: [healthDays.kind, healthDays.date], set: { raw: row.raw, syncedAt } })
            .run();
        }
      });
      count += rows.length;
    }
    setState(db, stateKey, today);
    result[kind] = count;
  }
  return result;
}
