import { addDays } from "../../dates";
import { getDb, type Db } from "../../db";
import { findSimilar } from "../../metrics/compare";
import { trainingLoadSeries } from "../../metrics/load";
import { resultLabel } from "../../metrics/padel";
import { hasRoute, type Sport, typeLabel } from "../../metrics/sport";
import { computeSplits } from "../../metrics/splits";
import { formatDuration, formatPace, formatSpeed } from "../../metrics/units";
import { hrZonesFromSummary, zonesFromFit } from "../../metrics/zones";
import type { ActivityListItem, Fields } from "../../contract/activities";
import type { ActivityDetail } from "../../queries/activity-detail";
import { healthRange } from "../../queries/health";

// What the model sees about one activity. Everything is computed here and kept small: rounded
// numbers, units in the key names, summaries instead of raw streams. Every value is "as of" the
// activity, never today, so the context (and its hash) does not change as new data arrives.

const MAX_SPLITS = 50;
const MAX_NOTE_CHARS = 1_000;
const SIMILAR = 5;
const RECENT_DAYS = 7;

const DURATION_SPORTS: Sport[] = ["racket", "strength", "mindbody"]; // moving time means nothing there

type Num = number | null | undefined;
const round = (v: Num, digits = 0) =>
  typeof v === "number" && Number.isFinite(v) ? Number(v.toFixed(digits)) : undefined;
const num = (raw: Fields | null | undefined, key: string) =>
  typeof raw?.[key] === "number" ? (raw[key] as number) : null;
const minutes = (s: Num) => round(typeof s === "number" ? s / 60 : null);
const label = (v: unknown) =>
  typeof v === "string" && v !== "UNKNOWN" ? v.toLowerCase().replace(/_/g, " ") : undefined;
const dayOf = (startLocal: string) => startLocal.slice(0, 10);

function speedFields(sport: Sport, mps: Num): { pace?: string; speed?: string } {
  if (!mps) return {};
  if (sport === "running" || sport === "hiking") return { pace: formatPace(mps) };
  if (sport === "swimming") return { pace: formatPace(mps, 100) };
  if (sport === "cycling" || sport === "other") return { speed: formatSpeed(mps) };
  return {};
}

// Court, gym and mat sessions report a distance from wrist movement; it means nothing.
const hasDistance = (sport: Sport) => hasRoute(sport) || sport === "swimming";

function timeOf(a: { sport: Sport; movingS: Num; durationS: Num }) {
  return DURATION_SPORTS.includes(a.sport) ? a.durationS : (a.movingS ?? a.durationS);
}

// Garmin stores RPE ×10 (40 = 4/10) and feel on a 0–100 scale in steps of 25.
const FEEL = ["very weak", "weak", "normal", "strong", "very strong"];
function perceived(session: Fields | null) {
  const rpe = num(session, "workoutRpe");
  const feel = num(session, "workoutFeel");
  return {
    rpe: rpe ? `${round(rpe / 10)}/10` : undefined,
    feel: feel !== null ? FEEL[Math.min(4, Math.max(0, Math.round(feel / 25)))] : undefined,
  };
}

function splitRows(detail: ActivityDetail) {
  const { activity: a, streams } = detail;
  if (!streams?.dist || !hasRoute(a.sport) || !a.distanceM) return undefined;
  let every = a.sport === "cycling" ? 5000 : 1000;
  while (a.distanceM / every > MAX_SPLITS) every *= 5;
  const rows = computeSplits(streams, every).map((s) => ({
    n: s.index,
    ...(s.partial ? { partialKm: round(s.distanceM / 1000, 2) } : {}),
    ...speedFields(a.sport, s.avgSpeedMps),
    hr: round(s.avgHr),
    powerW: round(s.avgPower),
    upM: round(s.elevGainM),
    downM: round(s.elevLossM),
  }));
  return { everyKm: every / 1000, rows };
}

// Auto-laps by distance repeat the splits; manual laps and workout steps carry real structure.
function lapRows(detail: ActivityDetail) {
  const { laps, activity: a } = detail;
  if (laps.length < 2 || laps.length > 40) return undefined;
  if (!laps.some((l) => l.lapTrigger === "manual" || typeof l.wktStepIndex === "number")) return undefined;
  return laps.map((l, i) => ({
    lap: i + 1,
    type: typeof l.intensity === "string" ? l.intensity : undefined,
    durationS: round(num(l, "totalTimerTime")),
    distanceM: round(num(l, "totalDistance")),
    ...speedFields(a.sport, num(l, "enhancedAvgSpeed")),
    hr: round(num(l, "avgHeartRate")),
    powerW: round(num(l, "avgPower")),
  }));
}

function zoneShares(detail: ActivityDetail) {
  const zones = zonesFromFit(detail.timeInZone).hr ?? hrZonesFromSummary(detail.raw);
  if (!zones) return undefined;
  const total = zones.reduce((sum, z) => sum + z.seconds, 0);
  if (!total) return undefined;
  return zones
    .filter((z) => z.zone > 0)
    .map((z) => ({
      zone: z.zone,
      bpm: z.low !== null && z.high !== null ? `${z.low}-${z.high}` : undefined,
      pct: round((z.seconds / total) * 100),
    }));
}

const BEST_EFFORTS: [string, string][] = [
  ["fastestSplit_1000", "1 km"],
  ["fastestSplit_5000", "5 km"],
  ["fastestSplit_10000", "10 km"],
  ["fastestSplit_21098", "half marathon"],
  ["fastestSplit_42195", "marathon"],
];

// One activity in a line, for lists the model reads (similar sessions, search results).
export function summarizeActivity(a: ActivityListItem) {
  return {
    id: a.id,
    date: dayOf(a.startLocal),
    name: a.name ?? undefined,
    type: typeLabel(a.typeKey),
    race: a.eventType === "race" || undefined,
    durationMin: minutes(timeOf(a)),
    distanceKm: a.distanceM && hasDistance(a.sport) ? round(a.distanceM / 1000, 1) : undefined,
    ...speedFields(a.sport, a.avgSpeedMps),
    hr: round(a.avgHr),
    upM: round(a.elevGainM),
    load: round(a.trainingLoad),
    note: a.note ? a.note.slice(0, 80) : undefined,
  };
}

function compactListItem(a: ActivityListItem, target: ActivityListItem | ActivityDetail["activity"]) {
  return {
    date: dayOf(a.startLocal),
    daysBefore: Math.round((target.startUtc - a.startUtc) / 86_400_000),
    type: typeLabel(a.typeKey),
    durationMin: minutes(timeOf(a)),
    distanceKm: a.distanceM && hasDistance(a.sport) ? round(a.distanceM / 1000, 1) : undefined,
    ...speedFields(a.sport, a.avgSpeedMps),
    hr: round(a.avgHr),
    upM: round(a.elevGainM),
    load: round(a.trainingLoad),
  };
}

function recovery(date: string, db: Db) {
  const days = healthRange(addDays(date, -28), date, db);
  const today = days.at(-1);
  if (!today) return undefined;
  const prior = days
    .slice(0, -1)
    .map((d) => d.restingHr)
    .filter((v): v is number => v !== null);
  const restingAvg = prior.length >= 7 ? prior.reduce((a, b) => a + b, 0) / prior.length : null;
  const out = {
    sleepScore: round(today.sleepScore),
    sleepH: today.sleepSeconds ? round(today.sleepSeconds / 3600, 1) : undefined,
    hrvLastNightMs: round(today.hrvLastNight),
    hrvWeeklyMs: round(today.hrvWeekly),
    hrvBaselineMs:
      today.hrvBalancedLow !== null && today.hrvBalancedUpper !== null
        ? `${today.hrvBalancedLow}-${today.hrvBalancedUpper}`
        : undefined,
    hrvStatus: label(today.hrvStatus),
    restingHr: round(today.restingHr),
    restingHr28dAvg: round(restingAvg),
    bodyBatteryMax: round(today.bodyBatteryMax),
  };
  return Object.values(out).some((v) => v !== undefined) ? out : undefined;
}

function loadOn(target: ActivityDetail["activity"], all: ActivityListItem[]) {
  const date = dayOf(target.startLocal);
  const upTo = all.filter((a) => a.startUtc <= target.startUtc);
  const day = trainingLoadSeries(upTo, date).at(-1);
  if (!day || day.date !== date) return undefined;
  return {
    fitnessCtl: round(day.ctl),
    fatigueAtl: round(day.atl),
    formTsbBefore: round(day.tsb),
    acuteChronicRatio: day.ctl > 0 ? round(day.atl / day.ctl, 2) : undefined,
  };
}

export type ActivityContext = ReturnType<typeof buildActivityContext>;

export function buildActivityContext(
  detail: ActivityDetail,
  { all, db = getDb() }: { all: ActivityListItem[]; db?: Db },
) {
  const { activity: a, raw, session } = detail;
  const item = all.find((x) => x.id === a.id);
  const date = dayOf(a.startLocal);
  const time = timeOf(a);

  const effort = BEST_EFFORTS.flatMap(([key, name]) => {
    const s = a.sport === "running" ? num(raw, key) : null;
    return s ? [[name, formatDuration(s)] as const] : [];
  });
  const gct = num(raw, "avgGroundContactTime");
  const note = item?.note?.trim();
  const padel = item?.padelSets?.length ? resultLabel(item.padelSets) : null;
  const earlier = all.filter((x) => x.startUtc < a.startUtc);
  const similar = findSimilar(a, earlier).slice(0, SIMILAR);
  const recent = earlier.filter((x) => a.startUtc - x.startUtc <= RECENT_DAYS * 86_400_000);

  return {
    activity: {
      name: a.name ?? undefined,
      type: typeLabel(a.typeKey),
      race: a.eventType === "race" || undefined,
      start: a.startLocal.slice(0, 16),
      location: a.locationName ?? undefined,
      durationMin: minutes(time),
      elapsedMin: a.elapsedS && time && a.elapsedS - time > 120 ? minutes(a.elapsedS) : undefined,
      distanceKm: a.distanceM && hasDistance(a.sport) ? round(a.distanceM / 1000, 2) : undefined,
      ...speedFields(a.sport, a.avgSpeedMps),
      gradeAdjustedPace:
        a.sport === "running" && num(raw, "avgGradeAdjustedSpeed")
          ? formatPace(num(raw, "avgGradeAdjustedSpeed"))
          : undefined,
      upM: round(a.elevGainM),
      downM: round(a.elevLossM),
      avgHr: round(a.avgHr),
      maxHr: round(a.maxHr),
      avgPowerW: round(a.avgPowerW),
      cadence: a.sport !== "racket" ? round(a.avgCadence) : undefined,
      trainingLoad: round(a.trainingLoad),
      aerobicTe: round(a.aerobicTe, 1),
      anaerobicTe: round(a.anaerobicTe, 1),
      primaryBenefit: label(raw.trainingEffectLabel),
      temperatureC: round(num(session, "avgTemperature")),
      calories: round(a.calories),
      ...perceived(session),
    },
    splits: splitRows(detail),
    laps: lapRows(detail),
    hrZones: zoneShares(detail),
    bestEfforts: effort.length ? Object.fromEntries(effort) : undefined,
    runningDynamics:
      a.sport === "running" && gct
        ? {
            groundContactMs: round(gct),
            verticalOscillationCm: round(num(raw, "avgVerticalOscillation"), 1),
            verticalRatioPct: round(num(raw, "avgVerticalRatio"), 1),
            strideM: num(raw, "avgStrideLength") ? round(num(raw, "avgStrideLength")! / 100, 2) : undefined,
          }
        : undefined,
    athleteNote: note ? note.slice(0, MAX_NOTE_CHARS) : undefined,
    padel: padel
      ? {
          result: padel.label === "W" ? "won" : padel.label === "L" ? "lost" : "unfinished",
          sets: padel.text,
          partner: item?.padelPartner ?? undefined,
        }
      : undefined,
    similarEarlier: similar.length ? similar.map((s) => compactListItem(s, a)) : undefined,
    previous7Days: recent.length ? recent.map((r) => compactListItem(r, a)) : undefined,
    trainingLoad: loadOn(a, all),
    recovery: recovery(date, db),
  };
}
