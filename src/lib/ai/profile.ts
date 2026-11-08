import { addDays } from "../dates";
import { getDb, type Db } from "../db";
import { SPORT_LABELS } from "../metrics/sport";
import { formatDuration } from "../metrics/units";
import { healthRange } from "../queries/health";
import { latestWatchZones, trainingActivities } from "../queries/training";
import { type FitnessSnapshot, fitnessSnapshot } from "../training/fitness";
import { PACE_ZONES } from "../training/vdot";

const round = (v: number, digits = 0) => Number(v.toFixed(digits));
const pace = (mps: number) => formatDuration(1000 / mps);

// The athlete in a few compact fields, for model prompts: what they do, how fit they are and
// which paces and heart rates mean what for them.
export function athleteProfile(s: FitnessSnapshot) {
  const zones = s.zones?.hrBounds;
  return {
    weeklyHoursLast8w: Object.fromEntries(
      s.volume
        .filter((v) => v.weeks8.hoursPerWeek >= 0.1)
        .map((v) => [SPORT_LABELS[v.sport], round(v.weeks8.hoursPerWeek, 1)]),
    ),
    runningVdot: s.vdot ? round(s.vdot.value, 1) : undefined,
    vdotNote: s.vdot?.manual
      ? "set by the athlete"
      : s.vdot?.detraining
        ? `lowered from ${round(s.vdot.measured, 1)} for ${s.vdot.detraining.gapDays} days without running`
        : undefined,
    runPacesPerKm: s.paces
      ? Object.fromEntries(PACE_ZONES.map((z) => [z, `${pace(s.paces![z].fastMps)}-${pace(s.paces![z].slowMps)}`]))
      : undefined,
    hrZonesBpm: zones
      ? Object.fromEntries(zones.slice(0, -1).map((low, i) => [`z${i + 1}`, `${low}-${zones[i + 1]}`]))
      : undefined,
    maxHr: s.zones?.maxHr ?? undefined,
    thresholdHr: s.zones?.thresholdHr ?? undefined,
    longestRunLast8w: s.longestRun8w
      ? `${round(s.longestRun8w.km, 1)} km, ${Math.round(s.longestRun8w.minutes)} min (${s.longestRun8w.date})`
      : undefined,
  };
}

export type AthleteProfile = ReturnType<typeof athleteProfile>;

// The profile as it was just before a moment in time (an activity's start), so feedback written
// about it never changes because of later data. A manual VDOT is left out for the same reason.
export function athleteProfileBefore(startUtc: number, date: string, db: Db = getDb()): AthleteProfile {
  const activities = trainingActivities(db).filter((a) => a.startUtc < startUtc);
  const snapshot = fitnessSnapshot(
    { activities, health: healthRange(addDays(date, -34), date, db), zones: latestWatchZones("running", db) },
    date,
  );
  return athleteProfile(snapshot);
}
