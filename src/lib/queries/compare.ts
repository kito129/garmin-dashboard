import type { CompareItem } from "../contract/activities";
import { getDb, type Db } from "../db";
import { hasRoute, type Sport } from "../metrics/sport";
import { computeSplits } from "../metrics/splits";
import { hrZonesFromSummary, zonesFromFit } from "../metrics/zones";
import { getActivityDetail } from "./activity-detail";

export function compareView(
  ids: number[],
  db: Db = getDb(),
): { sport: Sport; splitEvery: number; items: CompareItem[] } | null {
  const details = ids.map((id) => getActivityDetail(id, db)).filter((d) => d !== null);
  if (details.length < 1) return null;

  // The first activity is the reference: its sport decides the metrics and split length.
  const sport = details[0].activity.sport;
  const splitEvery = sport === "cycling" ? 5000 : 1000;

  const items: CompareItem[] = details.map(({ activity: a, raw, streams, timeInZone }) => ({
    id: a.id,
    name: a.name || "Untitled",
    sport: a.sport,
    typeKey: a.typeKey,
    startLocal: a.startLocal,
    stats: {
      distanceM: a.distanceM,
      movingS: a.movingS ?? a.durationS,
      avgSpeedMps: a.avgSpeedMps,
      gapMps: typeof raw.avgGradeAdjustedSpeed === "number" ? raw.avgGradeAdjustedSpeed : null,
      elevGainM: a.elevGainM,
      avgHr: a.avgHr,
      maxHr: a.maxHr,
      avgPowerW: a.avgPowerW,
      avgCadence: a.avgCadence,
      trainingLoad: a.trainingLoad,
      aerobicTe: a.aerobicTe,
      calories: a.calories,
    },
    streams,
    splits: streams && hasRoute(sport) ? computeSplits(streams, splitEvery) : [],
    hrZones: zonesFromFit(timeInZone).hr ?? hrZonesFromSummary(raw),
  }));

  return { sport, splitEvery, items };
}
