import { and, count, desc, eq, getTableColumns, gte, inArray, like, lte, or, type SQL, sql } from "drizzle-orm";
import { getDb, type Db } from "../db";
import type {
  ActivityListItem,
  ActivitySearchResult,
  ReferenceChoicesParams,
  SearchTotals,
} from "../contract/activities";
import { activities, activityNotes, padelMatches } from "../db/schema";
import { findSimilar } from "../metrics/compare";
import type { Sport } from "../metrics/sport";
import { sameSport } from "../training/goal-reference";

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
  sports?: Sport[]; // any of these; empty means every sport
  from?: string; // YYYY-MM-DD, inclusive
  to?: string;
  text?: string; // matches the name, the place or your note
  textAll?: boolean; // text also matches the type and the padel partner and opponents, as the explorer does
  similarTo?: number; // only activities similar to this one, newest first
  raceOnly?: boolean;
  sortBy?: (typeof SEARCH_SORTS)[number];
  limit?: number | null; // null: every row; omitted: 20; otherwise clamped to 1..50
};

const SORT_COLUMNS: Record<(typeof SEARCH_SORTS)[number], SQL> = {
  date: sql`${activities.startUtc}`,
  distance: sql`${activities.distanceM}`,
  duration: sql`coalesce(${activities.movingS}, ${activities.durationS})`,
  load: sql`${activities.trainingLoad}`,
  elevation: sql`${activities.elevGainM}`,
};
const MAX_SEARCH = 50;

// The explorer's text match: a lowercase substring of these fields joined by spaces.
const matchesAll = (a: ActivityListItem, needle: string) =>
  [a.name, a.locationName, a.typeKey, a.note, a.padelPartner, a.padelOpponents]
    .join(" ")
    .toLowerCase()
    .includes(needle);

function sumTotals(rows: ActivityListItem[]): SearchTotals {
  const sum = (pick: (a: ActivityListItem) => number | null) => rows.reduce((total, a) => total + (pick(a) ?? 0), 0);
  return {
    count: rows.length,
    distance: sum((a) => a.distanceM),
    time: sum((a) => a.movingS ?? a.durationS),
    elevGain: sum((a) => a.elevGainM),
    load: sum((a) => a.trainingLoad),
  };
}

function sportCounts(db: Db): Partial<Record<Sport, number>> {
  const rows = db.select({ sport: activities.sport, n: count() }).from(activities).groupBy(activities.sport).all();
  return Object.fromEntries(rows.map((r) => [r.sport, r.n]));
}

// Filtered, sorted activities (newest first by default), how many matched, the totals over every match and
// the activities per sport over the whole history. Every match is loaded (a few hundred rows), so the totals
// and the explorer's text match run on the same set. The default text match stays a SQL LIKE, as the coach
// has always used it; textAll matches in JS exactly as the explorer did in the browser. With similarTo the
// other filters still apply, the reference itself need not pass them, and the order is findSimilar's.
export function searchActivities(q: ActivitySearch, db: Db = getDb()): ActivitySearchResult {
  const text = q.text?.trim() ?? "";
  const pattern = `%${text}%`;
  const where = and(
    q.sport ? eq(activities.sport, q.sport) : undefined,
    q.sports?.length ? inArray(activities.sport, q.sports) : undefined,
    q.from ? gte(activities.startLocal, q.from) : undefined,
    q.to ? lte(activities.startLocal, `${q.to} 23:59:59`) : undefined,
    q.raceOnly ? eq(activities.eventType, "race") : undefined,
    text && !q.textAll
      ? or(like(activities.name, pattern), like(activities.locationName, pattern), like(activityNotes.text, pattern))
      : undefined,
  );
  let matches = listQuery(db)
    .where(where)
    .orderBy(sql`${SORT_COLUMNS[q.sortBy ?? "date"]} desc nulls last`)
    .all()
    .map(withSport);
  if (text && q.textAll) matches = matches.filter((a) => matchesAll(a, text.toLowerCase()));
  if (q.similarTo !== undefined) {
    const reference = listQuery(db).where(eq(activities.id, q.similarTo)).get();
    matches = reference ? findSimilar(reference, matches) : [];
  }
  const limit = q.limit === null ? matches.length : Math.min(Math.max(q.limit ?? 20, 1), MAX_SEARCH);
  return { total: matches.length, rows: matches.slice(0, limit), counts: sportCounts(db), totals: sumTotals(matches) };
}

// How far from the goal's distance a race can be and still be offered as its reference (a trail race
// is compared by climbing too, so this is wider than the 15% the automatic match uses).
const REFERENCE_DISTANCE_TOLERANCE = 0.35;
const MAX_REFERENCES = 40;

// Efforts of the same sport before the event, near its distance when it has one, and always the one
// already chosen. It filters first and then keeps the 40 newest, so with many matches the cap can drop the
// goal's own reference, as the goal dialog always did.
export function referenceChoices(p: ReferenceChoicesParams, db: Db = getDb()): ActivityListItem[] {
  const distanceKm = p.distanceKm ?? 0;
  return listActivities(db)
    .filter((a) => {
      const close =
        !distanceKm ||
        (a.distanceM !== null &&
          Math.abs(a.distanceM / 1000 - distanceKm) <= distanceKm * REFERENCE_DISTANCE_TOLERANCE);
      return (
        a.id === p.includeId ||
        (sameSport(p.sport, a.sport) &&
          close &&
          a.durationS !== null &&
          (!p.before || a.startLocal.slice(0, 10) < p.before))
      );
    })
    .slice(0, MAX_REFERENCES);
}

// Marks every FIT file for download and parsing again on the next sync.
export function markAllFitsPending(db: Db = getDb()) {
  db.update(activities).set({ fitStatus: "pending" }).run();
}
