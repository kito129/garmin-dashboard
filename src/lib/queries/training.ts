import { and, desc, eq, getTableColumns, isNotNull, sql } from "drizzle-orm";
import { getDb, type Db } from "../db";
import { activities, activityFit } from "../db/schema";
import type { Sport } from "../metrics/sport";

const { raw: _raw, syncedAt: _synced, fitError: _fitError, ...columns } = getTableColumns(activities);

function parseZones(json: string | null): number[] | null {
  if (!json) return null;
  const zones = (JSON.parse(json) as (number | null)[]).map((s) => (typeof s === "number" ? s : 0));
  return zones.some((s) => s > 0) ? zones : null;
}

// Every activity with the summary fields the training calculations need (no raw JSON, no streams).
export function trainingActivities(db: Db = getDb()) {
  return db
    .select({
      ...columns,
      gapMps: sql<number | null>`json_extract(${activities.raw}, '$.avgGradeAdjustedSpeed')`,
      teLabel: sql<string | null>`json_extract(${activities.raw}, '$.trainingEffectLabel')`,
      best5k: sql<number | null>`json_extract(${activities.raw}, '$.fastestSplit_5000')`,
      best10k: sql<number | null>`json_extract(${activities.raw}, '$.fastestSplit_10000')`,
      bestHalf: sql<number | null>`json_extract(${activities.raw}, '$.fastestSplit_21098')`,
      bestMarathon: sql<number | null>`json_extract(${activities.raw}, '$.fastestSplit_42195')`,
      // Seconds in heart-rate zones 1-5, as Garmin summarises them (also for GPX imports, unlike FIT).
      zonesJson: sql<string | null>`json_array(${sql.raw(
        [1, 2, 3, 4, 5].map((z) => `json_extract(raw, '$.hrTimeInZone_${z}')`).join(", "),
      )})`,
    })
    .from(activities)
    .orderBy(desc(activities.startUtc))
    .all()
    .map(({ zonesJson, ...row }) => ({ ...row, sport: row.sport as Sport, zoneS: parseZones(zonesJson) }));
}

export type TrainingActivity = ReturnType<typeof trainingActivities>[number];

export type WatchZones = {
  hrBounds: number[]; // zone floors and the top: [z1 low, z2 low, …, z5 high]
  maxHr: number | null;
  thresholdHr: number | null;
  restingHr: number | null;
  ftpW: number | null;
};

const num = (v: unknown) => (typeof v === "number" && v > 0 ? v : null);

// The heart-rate zones (and running FTP) the watch used for the latest activity of a sport. They
// come from the FIT time-in-zone message, so they match what the watch shows.
export function latestWatchZones(sport: Sport, db: Db = getDb()): WatchZones | null {
  const rows = db
    .select({ timeInZone: activityFit.timeInZone })
    .from(activityFit)
    .innerJoin(activities, eq(activities.id, activityFit.activityId))
    .where(and(eq(activities.sport, sport), isNotNull(activityFit.timeInZone)))
    .orderBy(desc(activities.startUtc))
    .limit(5)
    .all();
  for (const { timeInZone } of rows) {
    const session = (timeInZone as Record<string, unknown>[] | null)?.find((z) => z.referenceMesg === "session");
    const bounds = Array.isArray(session?.hrZoneHighBoundary)
      ? (session.hrZoneHighBoundary as unknown[]).filter((v) => typeof v === "number")
      : [];
    if (bounds.length < 3) continue;
    return {
      hrBounds: bounds as number[],
      maxHr: num(session!.maxHeartRate),
      thresholdHr: num(session!.thresholdHeartRate),
      restingHr: num(session!.restingHeartRate),
      ftpW: num(session!.functionalThresholdPower),
    };
  }
  return null;
}
