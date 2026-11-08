import { and, between, count, max, min } from "drizzle-orm";
import { getDb, type Db } from "../db";
import { healthDays } from "../db/schema";

type Json = Record<string, unknown>;

const obj = (value: unknown): Json => (value && typeof value === "object" ? (value as Json) : {});
const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const str = (value: unknown): string | null => (typeof value === "string" ? value : null);
const minutes = (ms: unknown) => (num(ms) === null ? null : num(ms)! / 60_000);

// One calendar day of health data, flattened from Garmin's daily summary, sleep, HRV and weight.
export type HealthDay = {
  date: string;
  restingHr: number | null;
  minHr: number | null;
  maxHr: number | null;
  steps: number | null;
  stepsGoal: number | null;
  floors: number | null;
  activeKcal: number | null;
  intensityModerate: number | null;
  intensityVigorous: number | null;
  intensityGoal: number | null;
  stressAvg: number | null;
  stressRestMin: number | null;
  stressLowMin: number | null;
  stressMediumMin: number | null;
  stressHighMin: number | null;
  bodyBatteryMax: number | null;
  bodyBatteryMin: number | null;
  bodyBatteryCharged: number | null;
  bodyBatteryDrained: number | null;
  respirationAvg: number | null;
  spo2Avg: number | null;
  hydrationMl: number | null;
  hydrationGoalMl: number | null;
  sleepSeconds: number | null;
  deepSeconds: number | null;
  lightSeconds: number | null;
  remSeconds: number | null;
  awakeSeconds: number | null;
  sleepScore: number | null;
  sleepQuality: string | null;
  sleepNeedMin: number | null;
  sleepAvgHr: number | null;
  sleepStress: number | null;
  hrvLastNight: number | null;
  hrvWeekly: number | null;
  hrvBalancedLow: number | null;
  hrvBalancedUpper: number | null;
  hrvStatus: string | null;
  weightKg: number | null;
  bmi: number | null;
  bodyFatPct: number | null;
  muscleKg: number | null;
};

function fromSummary(raw: Json): Partial<HealthDay> {
  const hr = obj(raw.heartRate);
  const movement = obj(raw.movement);
  const steps = obj(movement.steps);
  const intensity = obj(raw.intensityMinutes);
  const stress = obj(raw.stress);
  const bb = obj(raw.bodyBattery);
  const hydration = obj(raw.hydration);
  return {
    restingHr: num(hr.restingValue),
    minHr: num(hr.minValue),
    maxHr: num(hr.maxValue),
    steps: num(steps.value),
    stepsGoal: num(steps.goal),
    floors: num(obj(movement.floorsAscended).value),
    activeKcal: num(obj(raw.calories).burnedActive),
    intensityModerate: num(intensity.moderate),
    intensityVigorous: num(intensity.vigorous),
    intensityGoal: num(intensity.goal),
    // Garmin reports -1/-2 when there was not enough data for a stress value.
    stressAvg: (num(stress.avgLevel) ?? -1) >= 0 ? num(stress.avgLevel) : null,
    stressRestMin: minutes(stress.restDurationInMillis),
    stressLowMin: minutes(stress.lowStressDurationInMillis),
    stressMediumMin: minutes(stress.mediumStressDurationInMillis),
    stressHighMin: minutes(stress.highStressDurationInMillis),
    bodyBatteryMax: num(bb.maxValue),
    bodyBatteryMin: num(bb.minValue),
    bodyBatteryCharged: num(bb.chargedValue),
    bodyBatteryDrained: num(bb.drainedValue),
    respirationAvg: num(obj(raw.respiration).avgValue),
    spo2Avg: num(obj(raw.pulseOx).avgValue),
    hydrationMl: num(hydration.consumedInMl),
    hydrationGoalMl: num(hydration.goalInMl),
  };
}

function fromSleep(raw: Json): Partial<HealthDay> {
  const overall = obj(obj(raw.sleepScores).overall);
  return {
    sleepSeconds: num(raw.sleepTimeSeconds) || null,
    deepSeconds: num(raw.deepSleepSeconds),
    lightSeconds: num(raw.lightSleepSeconds),
    remSeconds: num(raw.remSleepSeconds),
    awakeSeconds: num(raw.awakeSleepSeconds),
    sleepScore: num(overall.value),
    sleepQuality: str(overall.qualifierKey),
    sleepNeedMin: num(obj(raw.sleepNeed).actual),
    sleepAvgHr: num(raw.avgHeartRate),
    sleepStress: num(raw.avgSleepStress),
  };
}

function fromHrv(raw: Json): Partial<HealthDay> {
  const baseline = obj(raw.baseline);
  return {
    hrvLastNight: num(raw.lastNightAvg),
    hrvWeekly: num(raw.weeklyAvg),
    hrvBalancedLow: num(baseline.balancedLow),
    hrvBalancedUpper: num(baseline.balancedUpper),
    hrvStatus: str(raw.status),
  };
}

function fromWeight(raw: Json): Partial<HealthDay> {
  const latest = obj(raw.latestWeight);
  const grams = (v: unknown) => (num(v) === null ? null : num(v)! / 1000);
  return {
    weightKg: grams(latest.weight),
    bmi: num(latest.bmi),
    bodyFatPct: num(latest.bodyFat),
    muscleKg: grams(latest.muscleMass),
  };
}

const EXTRACT = { summary: fromSummary, sleep: fromSleep, hrv: fromHrv, weight: fromWeight };

const EMPTY = Object.fromEntries(
  [
    ...Object.keys(fromSummary({})),
    ...Object.keys(fromSleep({})),
    ...Object.keys(fromHrv({})),
    ...Object.keys(fromWeight({})),
  ].map((k) => [k, null]),
) as Omit<HealthDay, "date">;

// Every calendar day in [from, to], with nulls where Garmin has nothing, so charts keep gaps.
export function healthRange(from: string, to: string, db: Db = getDb()): HealthDay[] {
  const rows = db
    .select()
    .from(healthDays)
    .where(and(between(healthDays.date, from, to)))
    .all();
  const byDate = new Map<string, HealthDay>();
  for (let d = new Date(`${from}T12:00:00Z`); d.toISOString().slice(0, 10) <= to; d.setUTCDate(d.getUTCDate() + 1)) {
    const date = d.toISOString().slice(0, 10);
    byDate.set(date, { date, ...EMPTY });
  }
  for (const row of rows) {
    const day = byDate.get(row.date);
    if (day) Object.assign(day, EXTRACT[row.kind](obj(row.raw)));
  }
  return [...byDate.values()];
}

export function healthCoverage(db: Db = getDb()) {
  return db
    .select({ kind: healthDays.kind, days: count(), from: min(healthDays.date), to: max(healthDays.date) })
    .from(healthDays)
    .groupBy(healthDays.kind)
    .all();
}
