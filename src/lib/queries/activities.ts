import { and, count, desc, eq, getTableColumns, gte, like, lte, or, type SQL, sql } from "drizzle-orm";
import { getDb, type Db } from "../db";
import type { ActivityListItem } from "../contract/activities";
import { activities, activityNotes, padelMatches } from "../db/schema";
import type { Sport } from "../metrics/sport";

export function omit<T extends object, K extends keyof T>(source: T, keys: K[]): Omit<T, K> {
  const copy = { ...source };
  for (const key of keys) delete copy[key];
  return copy;
}

// Everything but the heavy raw JSON and sync bookkeeping.
const listColumns = omit(getTableColumns(activities), ["raw", "syncedAt", "fitError"]);

function listQuery(db: Db) {
  return db
    .select({
      ...listColumns,
      gapMps: sql<number | null>`json_extract(${activities.raw}, '$.avgGradeAdjustedSpeed')`,
      // Fastest time (s) over these distances within the activity, for runs.
      best1k: sql<number | null>`json_extract(${activities.raw}, '$.fastestSplit_1000')`,
      best5k: sql<number | null>`json_extract(${activities.raw}, '$.fastestSplit_5000')`,
      best10k: sql<number | null>`json_extract(${activities.raw}, '$.fastestSplit_10000')`,
      bestHalf: sql<number | null>`json_extract(${activities.raw}, '$.fastestSplit_21098')`,
      // Your annotations (local only).
      note: activityNotes.text,
      padelSets: padelMatches.sets,
      padelPartner: padelMatches.partner,
      padelOpponents: padelMatches.opponents,
    })
    .from(activities)
    .leftJoin(activityNotes, eq(activityNotes.activityId, activities.id))
    .leftJoin(padelMatches, eq(padelMatches.activityId, activities.id))
    .$dynamic();
}

type ListRow = Awaited<ReturnType<ReturnType<typeof listQuery>["all"]>>[number];
const withSport = (row: ListRow): ActivityListItem => ({ ...row, sport: row.sport as Sport });

export function listActivities(db: Db = getDb()): ActivityListItem[] {
  return listQuery(db).orderBy(desc(activities.startUtc)).all().map(withSport);
}

export const SEARCH_SORTS = ["date", "distance", "duration", "load", "elevation"] as const;
export type ActivitySearch = {
  sport?: Sport;
  from?: string; // YYYY-MM-DD, inclusive
  to?: string;
  text?: string; // matches the name, the place or your note
  raceOnly?: boolean;
  sortBy?: (typeof SEARCH_SORTS)[number];
  limit?: number;
};

const SORT_COLUMNS: Record<(typeof SEARCH_SORTS)[number], SQL> = {
  date: sql`${activities.startUtc}`,
  distance: sql`${activities.distanceM}`,
  duration: sql`coalesce(${activities.movingS}, ${activities.durationS})`,
  load: sql`${activities.trainingLoad}`,
  elevation: sql`${activities.elevGainM}`,
};
const MAX_SEARCH = 50;

// Filtered, sorted activities (newest first by default) and how many matched in total.
export function searchActivities(q: ActivitySearch, db: Db = getDb()): { total: number; rows: ActivityListItem[] } {
  const text = q.text?.trim() ? `%${q.text.trim()}%` : null;
  const where = and(
    q.sport ? eq(activities.sport, q.sport) : undefined,
    q.from ? gte(activities.startLocal, q.from) : undefined,
    q.to ? lte(activities.startLocal, `${q.to} 23:59:59`) : undefined,
    q.raceOnly ? eq(activities.eventType, "race") : undefined,
    text
      ? or(like(activities.name, text), like(activities.locationName, text), like(activityNotes.text, text))
      : undefined,
  );
  const limit = Math.min(Math.max(q.limit ?? 20, 1), MAX_SEARCH);
  const rows = listQuery(db)
    .where(where)
    .orderBy(sql`${SORT_COLUMNS[q.sortBy ?? "date"]} desc nulls last`)
    .limit(limit)
    .all()
    .map(withSport);
  const total =
    db
      .select({ n: count() })
      .from(activities)
      .leftJoin(activityNotes, eq(activityNotes.activityId, activities.id))
      .where(where)
      .get()?.n ?? 0;
  return { total, rows };
}

// Marks every FIT file for download and parsing again on the next sync.
export function markAllFitsPending(db: Db = getDb()) {
  db.update(activities).set({ fitStatus: "pending" }).run();
}
