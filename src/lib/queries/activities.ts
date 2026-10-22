import { desc, eq, getTableColumns, sql } from "drizzle-orm";
import { getDb, type Db } from "../db";
import { activities, activityNotes, padelMatches } from "../db/schema";
import type { Sport } from "../metrics/sport";

function omit<T extends object, K extends keyof T>(source: T, keys: K[]): Omit<T, K> {
  const copy = { ...source };
  for (const key of keys) delete copy[key];
  return copy;
}

// Everything but the heavy raw JSON and sync bookkeeping.
const listColumns = omit(getTableColumns(activities), ["raw", "syncedAt", "fitError"]);

export function listActivities(db: Db = getDb()) {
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
    .orderBy(desc(activities.startUtc))
    .all()
    .map((row) => ({ ...row, sport: row.sport as Sport }));
}

export type ActivityListItem = ReturnType<typeof listActivities>[number];
