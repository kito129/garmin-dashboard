import { aiConfig } from "../ai/config";
import { activityInsightState } from "../ai/feedback";
import type { ActivityView, Fields, Stat } from "../contract/activities";
import { getDb, type Db } from "../db";
import { findSimilar } from "../metrics/compare";
import { hasRoute } from "../metrics/sport";
import { formatDistance, formatDuration, formatNumber, formatPace, formatSpeed } from "../metrics/units";
import { hrZonesFromSummary, zonesFromFit } from "../metrics/zones";
import { listActivities, omit } from "./activities";
import { getNote, getPadel } from "./annotations";
import { type ActivityDetail, getActivityDetail } from "./activity-detail";

const n = (raw: Fields, key: string) => (typeof raw[key] === "number" ? (raw[key] as number) : null);

const BEST_EFFORTS: [string, string][] = [
  ["fastestSplit_1000", "1 km"],
  ["fastestSplit_1609", "1 mile"],
  ["fastestSplit_5000", "5 km"],
  ["fastestSplit_10000", "10 km"],
  ["fastestSplit_21098", "Half marathon"],
  ["fastestSplit_42195", "Marathon"],
];

const label = (value: unknown) =>
  typeof value === "string"
    ? value
        .toLowerCase()
        .split("_")
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ")
    : undefined;

function buildStats({ activity: a, raw }: ActivityDetail): Stat[] {
  const stats: Stat[] = [];
  const sport = a.sport;
  const time = a.movingS ?? a.durationS;

  if (a.distanceM) stats.push({ label: "Distance", value: formatDistance(a.distanceM) });
  stats.push({
    label: "Moving time",
    value: formatDuration(time),
    sub: a.elapsedS && time && a.elapsedS - time > 60 ? `${formatDuration(a.elapsedS)} elapsed` : undefined,
  });
  if (sport === "running" || sport === "hiking") {
    stats.push({ label: "Avg pace", value: formatPace(a.avgSpeedMps), sub: `best ${formatPace(a.maxSpeedMps)}` });
  } else if (sport === "swimming") {
    stats.push({ label: "Avg pace", value: formatPace(a.avgSpeedMps, 100) });
  } else if (sport === "cycling" || sport === "other") {
    stats.push({ label: "Avg speed", value: formatSpeed(a.avgSpeedMps), sub: `max ${formatSpeed(a.maxSpeedMps)}` });
  }
  if (hasRoute(sport) && a.elevGainM !== null) {
    stats.push({
      label: "Elevation gain",
      value: formatNumber(a.elevGainM, 0, " m"),
      sub: `−${formatNumber(a.elevLossM, 0, " m")}`,
    });
  }
  if (a.avgHr)
    stats.push({
      label: "Avg heart rate",
      value: formatNumber(a.avgHr, 0, " bpm"),
      sub: `max ${formatNumber(a.maxHr, 0)}`,
    });
  if (a.avgPowerW)
    stats.push({
      label: "Avg power",
      value: formatNumber(a.avgPowerW, 0, " W"),
      sub: a.normPowerW ? `NP ${Math.round(a.normPowerW)} W` : undefined,
    });
  if (a.avgCadence && sport !== "racket") {
    stats.push({ label: "Cadence", value: formatNumber(a.avgCadence, 0, sport === "cycling" ? " rpm" : " spm") });
  }
  if (sport === "running") {
    const gap = n(raw, "avgGradeAdjustedSpeed");
    if (gap) stats.push({ label: "Grade adjusted pace", value: formatPace(gap) });
    const gct = n(raw, "avgGroundContactTime");
    if (gct) {
      stats.push({
        label: "Running dynamics",
        value: `${Math.round(gct)} ms`,
        sub: [
          n(raw, "avgVerticalOscillation") && `VO ${formatNumber(n(raw, "avgVerticalOscillation"), 1, " cm")}`,
          n(raw, "avgVerticalRatio") && `VR ${formatNumber(n(raw, "avgVerticalRatio"), 1, "%")}`,
          n(raw, "avgStrideLength") && `stride ${formatNumber(n(raw, "avgStrideLength")! / 100, 2, " m")}`,
        ]
          .filter(Boolean)
          .join(" · "),
      });
    }
  }
  if (sport === "swimming") {
    if (n(raw, "averageSwolf")) stats.push({ label: "SWOLF", value: formatNumber(n(raw, "averageSwolf"), 0) });
    if (n(raw, "poolLength"))
      stats.push({
        label: "Pool",
        value: formatNumber(n(raw, "poolLength"), 0, " m"),
        sub: `${formatNumber(n(raw, "avgStrokes"), 1)} strokes/length`,
      });
  }
  if (a.trainingLoad !== null) {
    stats.push({
      label: "Training load",
      value: formatNumber(a.trainingLoad, 0),
      sub: `TE ${formatNumber(a.aerobicTe, 1)} aerobic · ${formatNumber(a.anaerobicTe, 1)} anaerobic`,
    });
  }
  if (a.calories) stats.push({ label: "Calories", value: formatNumber(a.calories, 0, " kcal") });
  const effect = label(raw.trainingEffectLabel);
  if (effect) stats.push({ label: "Primary benefit", value: effect });
  return stats;
}

export function activityView(id: number, db: Db = getDb()): ActivityView | null {
  const detail = getActivityDetail(id, db);
  if (!detail) return null;

  const { activity: a, raw, streams, laps, timeInZone } = detail;
  const zones = zonesFromFit(timeInZone);
  const all = listActivities(db);
  const insight = activityInsightState(detail, { all, db, language: aiConfig(db).language });

  return {
    activity: omit(a, ["raw", "syncedAt", "fitError"]),
    stats: buildStats(detail),
    hrZones: zones.hr ?? hrZonesFromSummary(raw),
    powerZones: zones.power,
    bestEfforts:
      a.sport === "running"
        ? BEST_EFFORTS.filter(([key]) => n(raw, key)).map(([key, name]) => ({
            label: name,
            seconds: n(raw, key)!,
            meters: Number(key.split("_")[1]),
          }))
        : [],
    laps,
    streams,
    description: typeof raw.description === "string" && raw.description ? raw.description : null,
    note: getNote(id, db),
    padel: getPadel(id, db),
    insight,
    similarIds: findSimilar(a, all).map((s) => s.id),
  };
}
