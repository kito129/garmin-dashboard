import { asc, eq, sql } from "drizzle-orm";
import type { RawRun } from "../contract/analysis";
import { getDb, type Db } from "../db";
import { activities } from "../db/schema";
import type { Sport } from "../metrics/sport";
import { parseZones } from "./training";

const rawField = (field: string) => sql<number | null>`json_extract(${activities.raw}, ${sql.raw(`'$.${field}'`)})`;

// Every run, oldest first, over the whole history. The pure functions in lib/analysis filter by type and range.
export function runRows(db: Db = getDb()): RawRun[] {
  return db
    .select({
      id: activities.id,
      name: activities.name,
      startLocal: activities.startLocal,
      sport: activities.sport,
      typeKey: activities.typeKey,
      distanceM: activities.distanceM,
      movingS: activities.movingS,
      durationS: activities.durationS,
      avgSpeedMps: activities.avgSpeedMps,
      maxSpeedMps: activities.maxSpeedMps,
      gapMps: rawField("avgGradeAdjustedSpeed"),
      avgHr: activities.avgHr,
      maxHr: activities.maxHr,
      avgCadence: activities.avgCadence,
      maxCadence: rawField("maxRunningCadenceInStepsPerMinute"),
      elevGainM: activities.elevGainM,
      elevLossM: activities.elevLossM,
      avgPowerW: activities.avgPowerW,
      maxPowerW: rawField("maxPower"),
      strideCm: rawField("avgStrideLength"),
      verticalRatio: rawField("avgVerticalRatio"),
      verticalOscillationCm: rawField("avgVerticalOscillation"),
      gctMs: rawField("avgGroundContactTime"),
      steps: rawField("steps"),
      // Not in the generated DTO type, but present on runs.
      bodyBatteryDelta: rawField("differenceBodyBattery"),
      trainingLoad: activities.trainingLoad,
      zonesJson: sql<string | null>`json_array(${sql.raw(
        [1, 2, 3, 4, 5].map((z) => `json_extract(raw, '$.hrTimeInZone_${z}')`).join(", "),
      )})`,
    })
    .from(activities)
    .where(eq(activities.sport, "running"))
    .orderBy(asc(activities.startUtc))
    .all()
    .map(({ zonesJson, strideCm, ...row }) => ({
      ...row,
      sport: row.sport as Sport,
      strideM: strideCm === null ? null : strideCm / 100,
      zoneS: parseZones(zonesJson),
    }));
}
