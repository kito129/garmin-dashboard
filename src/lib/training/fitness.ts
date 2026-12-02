import { addDays, daysBetween } from "../dates";
import { trainingLoadSeries } from "../metrics/load";
import type { Sport } from "../metrics/sport";
import type { HealthDay } from "../contract/health";
import type { TrainingActivity, WatchZones } from "../contract/training";
import { isEbike, sessionSeconds } from "./estimate";
import {
  type EffortCandidate,
  longestRunGap,
  type Paces,
  pickVdot,
  predictTime,
  RACE_DISTANCES,
  trainingPaces,
  type VdotEstimate,
} from "./vdot";

// Everything the coach and the plan builder need to know about current fitness, computed from
// the local history. Pure: the caller loads activities, health days and zones.

const STANDARD_DISTANCES = [5_000, 10_000, 21_097.5, 42_195];
const SNAP_TOLERANCE = 0.02;
const FLAT_SPLIT_MAX_CLIMB = 10; // m per km
const RACE_MAX_CLIMB = 15;
const GAP_FROM_CLIMB = 5;
const SPLITS: [keyof TrainingActivity, number][] = [
  ["best5k", 5_000],
  ["best10k", 10_000],
  ["bestHalf", 21_097.5],
  ["bestMarathon", 42_195],
];
// Splits on trails or a treadmill don't reflect flat-road fitness.
const ROAD_RUNS = new Set(["running", "track_running", "street_running"]);
export const AEROBIC_CROSS: Sport[] = ["cycling", "swimming", "hiking"];

const climbPerKm = (a: TrainingActivity) =>
  a.distanceM && a.elevGainM !== null ? a.elevGainM / (a.distanceM / 1000) : 0;

export function effortCandidates(activities: TrainingActivity[]): EffortCandidate[] {
  const out: EffortCandidate[] = [];
  for (const a of activities) {
    if (a.sport !== "running" || !a.distanceM) continue;
    const date = a.startLocal.slice(0, 10);
    const climb = climbPerKm(a);
    const time = a.durationS ?? a.movingS;
    if (a.eventType === "race" && time && climb <= RACE_MAX_CLIMB) {
      const standard = STANDARD_DISTANCES.find((d) => Math.abs(a.distanceM! - d) <= d * SNAP_TOLERANCE);
      // On rolling courses, Garmin's grade-adjusted speed gives the equivalent flat time.
      const flatTime = climb > GAP_FROM_CLIMB && a.gapMps && a.avgSpeedMps ? time * (a.avgSpeedMps / a.gapMps) : time;
      out.push({
        activityId: a.id,
        name: a.name,
        date,
        kind: "race",
        distanceM: standard ?? a.distanceM,
        timeS: flatTime,
      });
    }
    if (ROAD_RUNS.has(a.typeKey) && climb <= FLAT_SPLIT_MAX_CLIMB) {
      for (const [key, meters] of SPLITS) {
        const s = a[key];
        if (typeof s === "number" && s > 0)
          out.push({ activityId: a.id, name: a.name, date, kind: "split", distanceM: meters, timeS: s });
      }
    }
  }
  return out;
}

export type VolumeWindow = { hoursPerWeek: number; kmPerWeek: number; sessionsPerWeek: number; loadPerWeek: number };
export type SportVolume = { sport: Sport; weeks4: VolumeWindow; weeks8: VolumeWindow };

function volume(activities: TrainingActivity[], sport: Sport, from: string, to: string, weeks: number): VolumeWindow {
  const list = activities.filter(
    (a) =>
      a.sport === sport && !isEbike(a.typeKey) && a.startLocal.slice(0, 10) >= from && a.startLocal.slice(0, 10) <= to,
  );
  const sum = (f: (a: TrainingActivity) => number | null) => list.reduce((acc, a) => acc + (f(a) ?? 0), 0);
  return {
    hoursPerWeek: sum(sessionSeconds) / 3600 / weeks,
    kmPerWeek: sum((a) => a.distanceM) / 1000 / weeks,
    sessionsPerWeek: list.length / weeks,
    loadPerWeek: sum((a) => a.trainingLoad) / weeks,
  };
}

const mean = (values: (number | null)[]) => {
  const v = values.filter((x): x is number => x !== null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

export type ManualVdot = { value: number; note?: string | null; setAt: string };

export type FitnessSnapshot = {
  asOf: string;
  vdot: VdotEstimate | null;
  predictions: { label: string; meters: number; timeS: number }[];
  paces: Paces | null;
  zones: WatchZones | null;
  volume: SportVolume[];
  longestRun8w: { activityId: number; date: string; km: number; minutes: number } | null;
  load: { ctl: number; atl: number; tsb: number; ratio: number | null } | null;
  hrv: { status: string | null; avg7Ms: number | null; baselineLow: number | null; baselineHigh: number | null } | null;
  restingHr: { avg7: number | null; avg28: number | null } | null;
  daysSinceLastRun: number | null;
  longestRunGap90d: number | null;
};

export function fitnessSnapshot(
  input: {
    activities: TrainingActivity[];
    health: HealthDay[];
    zones: WatchZones | null;
    manualVdot?: ManualVdot | null;
  },
  today: string,
): FitnessSnapshot {
  const { activities, health, zones, manualVdot } = input;
  const past = activities.filter((a) => a.startLocal.slice(0, 10) <= today);
  const runs = past.filter((a) => a.sport === "running");
  const runDates = runs.map((a) => a.startLocal.slice(0, 10));
  const crossDates = past
    .filter((a) => AEROBIC_CROSS.includes(a.sport) && !isEbike(a.typeKey))
    .map((a) => a.startLocal.slice(0, 10));

  const vdot: VdotEstimate | null = manualVdot
    ? {
        value: manualVdot.value,
        measured: manualVdot.value,
        confidence: "high",
        source: null,
        detraining: null,
        manual: true,
      }
    : pickVdot(effortCandidates(past), { today, runDates, crossDates });

  const sports = [...new Set(past.filter((a) => !isEbike(a.typeKey)).map((a) => a.sport))];
  const volumeBySport = sports
    .map((sport) => ({
      sport,
      weeks4: volume(past, sport, addDays(today, -27), today, 4),
      weeks8: volume(past, sport, addDays(today, -55), today, 8),
    }))
    .filter((v) => v.weeks8.sessionsPerWeek > 0)
    .sort((a, b) => b.weeks8.hoursPerWeek - a.weeks8.hoursPerWeek);

  const recentRuns = runs.filter((a) => a.startLocal.slice(0, 10) >= addDays(today, -55));
  const longest = recentRuns.reduce<TrainingActivity | null>(
    (best, a) => ((a.distanceM ?? 0) > (best?.distanceM ?? 0) ? a : best),
    null,
  );

  const day = trainingLoadSeries(past, today).at(-1);
  const last7 = health.filter((d) => d.date > addDays(today, -7) && d.date <= today);
  const last28 = health.filter((d) => d.date > addDays(today, -28) && d.date <= today);
  const newestFirst = [...health].reverse();
  const latestHrv = newestFirst.find((d) => d.hrvStatus !== null) ?? newestFirst.find((d) => d.hrvLastNight !== null);
  const lastRun = [...runDates].sort().at(-1);

  return {
    asOf: today,
    vdot,
    predictions: vdot ? RACE_DISTANCES.map((r) => ({ ...r, timeS: predictTime(vdot.value, r.meters) })) : [],
    paces: vdot ? trainingPaces(vdot.value) : null,
    zones,
    volume: volumeBySport,
    longestRun8w:
      longest && longest.distanceM
        ? {
            activityId: longest.id,
            date: longest.startLocal.slice(0, 10),
            km: longest.distanceM / 1000,
            minutes: (sessionSeconds(longest) ?? 0) / 60,
          }
        : null,
    load: day ? { ctl: day.ctl, atl: day.atl, tsb: day.tsb, ratio: day.ctl > 0 ? day.atl / day.ctl : null } : null,
    hrv: latestHrv
      ? {
          status: latestHrv.hrvStatus,
          avg7Ms: mean(last7.map((d) => d.hrvLastNight)),
          baselineLow: latestHrv.hrvBalancedLow,
          baselineHigh: latestHrv.hrvBalancedUpper,
        }
      : null,
    restingHr: last28.some((d) => d.restingHr !== null)
      ? { avg7: mean(last7.map((d) => d.restingHr)), avg28: mean(last28.map((d) => d.restingHr)) }
      : null,
    daysSinceLastRun: lastRun ? daysBetween(lastRun, today) : null,
    longestRunGap90d: runDates.length ? longestRunGap(runDates, addDays(today, -90), today).days : null,
  };
}
