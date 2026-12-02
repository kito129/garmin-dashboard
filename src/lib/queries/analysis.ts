import { asc, eq, sql } from "drizzle-orm";
import { distributionData, runStats } from "../analysis/distribution";
import { dropShort, filterRuns, inRange, withDerived } from "../analysis/runs";
import { scatterData } from "../analysis/scatter";
import { volumeData } from "../analysis/volume";
import type { AnalysisParams, RawRun, RunAnalysis, RunFieldKey, ScatterData } from "../contract/analysis";
import { getDb, type Db } from "../db";
import { activities } from "../db/schema";
import { rangeStart } from "../metrics/range";
import type { Sport } from "../metrics/sport";
import { getSetting } from "./settings";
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

// Without `from`, the range starts at the earliest run over the whole history (a year back when there is none).
export function runAnalysis(params: AnalysisParams, db: Db = getDb()): RunAnalysis {
  const { to, run } = params;
  const shortDropped = params.excludeShort ? dropShort(runRows(db)) : runRows(db);
  const all = withDerived(shortDropped);
  const from = params.from ?? rangeStart("all", all, to);
  const goalKm = getSetting<{ km: number }>("training.yearlyKm", db)?.km ?? null;
  const volume = volumeData(all, { run, from, to, goalKm });
  // `restDays` is computed per type before the range cut, so the first run in range keeps its gap.
  const typed = inRange(withDerived(filterRuns(shortDropped, run)), from, to);
  return {
    from,
    to,
    count: typed.length,
    volume,
    distribution: distributionData(typed),
    stats: runStats(typed),
  };
}

// The same runs and range as `runAnalysis`; `restDays` is computed before the range cut, so the first run
// in range keeps its gap to the run before it.
export function scatterAnalysis(
  params: AnalysisParams & { x: RunFieldKey; ys: RunFieldKey[] },
  db: Db = getDb(),
): ScatterData {
  const { to, run, x, ys } = params;
  const all = params.excludeShort ? dropShort(runRows(db)) : runRows(db);
  const from = params.from ?? rangeStart("all", all, to);
  const rows = withDerived(filterRuns(all, run));
  return scatterData(inRange(rows, from, to), x, ys);
}
