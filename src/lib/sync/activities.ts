import { count, desc, getTableColumns, sql } from "drizzle-orm";
import { garmin, unwrap } from "../garmin/client";
import type { ActivitySummary } from "../garmin/types";
import type { Db } from "../db";
import { activities, type NewActivityRow } from "../db/schema";
import { sportFromTypeKey } from "../metrics/sport";
import { setState } from "../queries/sync-state";

const PAGE_SIZE = 500;
// Activities can be renamed or favorited after upload, so each sync re-reads a recent window.
const REFRESH_WINDOW_DAYS = 30;
const INSERT_CHUNK = 200;

type PageQuery = { start: number; limit: number; startDate?: string };
export type FetchPage = (query: PageQuery) => Promise<ActivitySummary[]>;

const fetchPageFromGarmin: FetchPage = (query) =>
  unwrap(garmin().GET("/activitylist-service/activities/search/activities", { params: { query } }));

const num = (value: number | undefined) => (typeof value === "number" && Number.isFinite(value) ? value : null);

function startUtcOf(a: ActivitySummary): number {
  if (typeof a.beginTimestamp === "number") return a.beginTimestamp;
  return a.startTimeGMT ? Date.parse(`${a.startTimeGMT.replace(" ", "T")}Z`) : NaN;
}

export function toActivityRow(a: ActivitySummary, syncedAt: number): NewActivityRow | null {
  const typeKey = a.activityType?.typeKey;
  const startUtc = startUtcOf(a);
  if (!a.activityId || !a.startTimeLocal || !typeKey || !Number.isFinite(startUtc)) return null;

  return {
    id: a.activityId,
    name: a.activityName ?? null,
    typeKey,
    sport: sportFromTypeKey(typeKey),
    eventType: a.eventType?.typeKey ?? null,
    startLocal: a.startTimeLocal,
    startUtc,
    distanceM: num(a.distance),
    durationS: num(a.duration),
    movingS: num(a.movingDuration),
    elapsedS: num(a.elapsedDuration),
    elevGainM: num(a.elevationGain),
    elevLossM: num(a.elevationLoss),
    avgSpeedMps: num(a.averageSpeed),
    maxSpeedMps: num(a.maxSpeed),
    avgHr: num(a.averageHR),
    maxHr: num(a.maxHR),
    calories: num(a.calories),
    avgPowerW: num(a.avgPower),
    normPowerW: num(a.normPower),
    avgCadence: num(a.averageRunningCadenceInStepsPerMinute) ?? num(a.averageBikingCadenceInRevPerMinute),
    aerobicTe: num(a.aerobicTrainingEffect),
    anaerobicTe: num(a.anaerobicTrainingEffect),
    trainingLoad: num(a.activityTrainingLoad),
    startLat: num(a.startLatitude),
    startLon: num(a.startLongitude),
    locationName: a.locationName ?? null,
    favorite: Boolean(a.favorite ?? a.isFavorite),
    raw: a,
    fitStatus: a.manualActivity ? "missing" : "pending",
    syncedAt,
  };
}

// On conflict refresh everything Garmin owns, but keep the local FIT bookkeeping.
const KEEP_ON_UPDATE = new Set(["id", "fitStatus", "fitError"]);
const updateSet = Object.fromEntries(
  Object.entries(getTableColumns(activities))
    .filter(([key]) => !KEEP_ON_UPDATE.has(key))
    .map(([key, column]) => [key, sql.raw(`excluded."${column.name}"`)]),
);

export function upsertActivities(db: Db, rows: NewActivityRow[]) {
  db.transaction((tx) => {
    for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
      tx.insert(activities)
        .values(rows.slice(i, i + INSERT_CHUNK))
        .onConflictDoUpdate({ target: activities.id, set: updateSet })
        .run();
    }
  });
}

const countActivities = (db: Db) => db.select({ n: count() }).from(activities).get()?.n ?? 0;

function daysBefore(isoDate: string, days: number): string {
  return new Date(Date.parse(`${isoDate}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
}

export type ActivitySyncResult = { fetched: number; created: number; skipped: number; since: string | null };

export async function syncActivities(
  db: Db,
  options: { full?: boolean; fetchPage?: FetchPage; pageSize?: number; now?: number } = {},
): Promise<ActivitySyncResult> {
  const fetchPage = options.fetchPage ?? fetchPageFromGarmin;
  const pageSize = options.pageSize ?? PAGE_SIZE;
  const syncedAt = options.now ?? Date.now();
  const before = countActivities(db);

  const latest = db
    .select({ startLocal: activities.startLocal })
    .from(activities)
    .orderBy(desc(activities.startUtc))
    .limit(1)
    .get();
  const since = !options.full && latest ? daysBefore(latest.startLocal.slice(0, 10), REFRESH_WINDOW_DAYS) : null;

  let fetched = 0;
  let skipped = 0;
  for (let start = 0; ; start += pageSize) {
    const page = await fetchPage({ start, limit: pageSize, ...(since && { startDate: since }) });
    const rows = page.map((a) => toActivityRow(a, syncedAt)).filter((row) => row !== null);
    upsertActivities(db, rows);
    fetched += page.length;
    skipped += page.length - rows.length;
    if (page.length < pageSize) break;
  }

  setState(db, "activities_synced_at", String(syncedAt));
  return { fetched, created: countActivities(db) - before, skipped, since };
}
