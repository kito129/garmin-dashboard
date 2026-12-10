import { asc, eq, sql } from "drizzle-orm";
import { distributionData, runStats } from "../analysis/distribution";
import { planProgressData, WINDOW_DAYS } from "../analysis/plan-progress";
import { dropShort, filterRuns, inRange, isEasyRun, withDerived } from "../analysis/runs";
import { scatterData } from "../analysis/scatter";
import { intensityByWeek, longRunsByWeek, rampByWeek } from "../analysis/standards";
import { vdotHistory } from "../analysis/vdot-history";
import { volumeData } from "../analysis/volume";
import type {
  AnalysisParams,
  PlanProgress,
  RangeParams,
  RawRun,
  RunAnalysis,
  RunFieldKey,
  RunRow,
  ScatterData,
} from "../contract/analysis";
import { getDb, type Db } from "../db";
import { activities } from "../db/schema";
import { trainingLoadSeries } from "../metrics/load";
import { rangeStart } from "../metrics/range";
import type { Sport } from "../metrics/sport";
import { addDays } from "../dates";
import { getPlan } from "./plans";
import { getSetting } from "./settings";
import { parseZones, trainingActivities } from "./training";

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
      teLabel: sql<string | null>`json_extract(${activities.raw}, '$.trainingEffectLabel')`,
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

// The one run pipeline: short runs out when asked, `from` at the earliest run left (a year back when none),
// then the type filter and the derived columns, then the range cut. `restDays` is computed per type before the
// range cut, so the first run in range keeps its gap to the run before it.
export function selectRuns(
  params: RangeParams,
  db: Db = getDb(),
): { from: string; shortDropped: RawRun[]; typed: RunRow[] } {
  const { to, run } = params;
  const rows = runRows(db);
  const shortDropped = params.excludeShort ? dropShort(rows) : rows;
  const from = params.from ?? rangeStart("all", shortDropped, to);
  const typed = inRange(withDerived(filterRuns(shortDropped, run)), from, to);
  return { from, shortDropped, typed };
}

export function runAnalysis(params: AnalysisParams, db: Db = getDb()): RunAnalysis {
  const { to, run } = params;
  const { from, shortDropped, typed } = selectRuns(params, db);
  const goalKm = getSetting<{ km: number }>("training.yearlyKm", db)?.km ?? null;
  const volume = volumeData(shortDropped, { run, from, to, goalKm });
  // The ramp and the VDOT cover the whole athlete: every sport, neither the run filter nor the short-run cut.
  const all = trainingActivities(db);
  const longRuns = longRunsByWeek(typed, from, to);
  const intensity = intensityByWeek(typed, from, to);
  return {
    from,
    to,
    count: typed.length,
    volume,
    distribution: distributionData(typed, params.binKm),
    stats: runStats(typed),
    standards: {
      weeks: longRuns.weeks,
      km: longRuns.km,
      longestKm: longRuns.longestKm,
      share: longRuns.share,
      low: intensity.low,
      moderate: intensity.moderate,
      high: intensity.high,
      ramp: rampByWeek(trainingLoadSeries(all, to), from, to).ramp,
      vdot: vdotHistory(all, from, to).vdot,
    },
  };
}

// The same runs and range as `runAnalysis`; `easyOnly` keeps the easy runs, as the Progress tiles do.
export function scatterAnalysis(
  params: RangeParams & { x: RunFieldKey; ys: RunFieldKey[]; easyOnly?: boolean },
  db: Db = getDb(),
): ScatterData {
  const { x, ys, easyOnly } = params;
  const { typed } = selectRuns(params, db);
  return scatterData(easyOnly ? typed.filter(isEasyRun) : typed, x, ys);
}

// Progress of a plan: the 28 days before it started against the latest 28 days of it, over every run (no
// type filter). Null for an unknown plan. Before the start the runs stop the day before it, so `now` stays null.
export function planProgress(
  planId: number,
  today: string,
  excludeShort: boolean,
  db: Db = getDb(),
): PlanProgress | null {
  const plan = getPlan(planId, db);
  if (!plan) return null;
  const { startDate, endDate } = plan;
  const from = addDays(startDate, -WINDOW_DAYS);
  const to = today < endDate ? today : endDate;
  const rows = selectRuns(
    { from, to: to < startDate ? addDays(startDate, -1) : to, run: "all", excludeShort },
    db,
  ).typed;
  return {
    from,
    to,
    started: today >= startDate,
    ...planProgressData({ rows, activities: trainingActivities(db), startDate, endDate }, today),
  };
}
