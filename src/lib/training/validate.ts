import { addDays, daysBetween } from "../dates";
import { SPORT_LABELS, type Sport } from "../metrics/sport";
import type { Intensity } from "./estimate";
import type { PlanInputs } from "../contract/plans";
import { WEEKDAYS } from "../contract/plans";
import { isKeySession } from "./compliance";
import { HIGH_ZONES, intensityDistribution, lowShare, workMinutes } from "./intensity";
import { type PlanParams, resolveParams } from "./plan-params";
import { isQualityKind } from "./kinds";
import type { SkeletonWeek } from "./skeleton";
import { type WorkoutSpec, type WorkoutStep, stepsSeconds } from "./workout";

// Checks one generated week against the rules. Errors make the AI try again (and are sent back
// to it as written); warnings are only shown.

export type DraftWorkout = {
  date: string;
  sport: Sport;
  kind: string;
  title: string;
  description?: string | null;
  durationS: number | null;
  intensity: Intensity;
  fixed: boolean;
  spec?: WorkoutSpec | null;
  steps?: WorkoutStep[] | null;
  // The AI's reason for the session, kept as its rationale.
  why?: string;
};

export type ValidationContext = {
  week: SkeletonWeek;
  inputs: PlanInputs;
  goalSport: Sport | null;
  previousLongMin: number | null;
  peakLongMin: number | null;
  race: { date: string; priority: "A" | "B" | "C" } | null;
  easySpeed?: number | null;
  // While recovering from an injury: the longest a run may be, in minutes (injury-risk.ts).
  injuryRunCapMin?: number | null;
  // The training model's numbers (plan-params.ts); classic when absent.
  params?: PlanParams;
};

export type Validation = { errors: string[]; warnings: string[] };

const minutes = (w: DraftWorkout) => (w.durationS ?? 0) / 60;
const label = (w: DraftWorkout) => `"${w.title}"`;

export const isQuality = (w: DraftWorkout) => isQualityKind(w.kind) || Boolean(w.spec?.work);
const isHardRun = (w: DraftWorkout, goalSport: Sport | null) =>
  w.sport === goalSport && (isKeySession(w) || isQuality(w));

// Minutes in a session's main set within some zones.
const mainSetMinutes = (w: DraftWorkout, zones: string[]) => workMinutes(w.spec, zones);

export function validateWeek(workouts: DraftWorkout[], ctx: ValidationContext): Validation {
  const params = ctx.params ?? resolveParams();
  const { week, inputs, goalSport } = ctx;
  const errors: string[] = [];
  const warnings: string[] = [];
  const dayOf = (w: DraftWorkout) => daysBetween(week.weekStart, w.date);
  const byDay = WEEKDAYS.map((_, d) => workouts.filter((w) => dayOf(w) === d));
  const goalWork = workouts.filter((w) => w.sport === goalSport && w.kind !== "race");

  // Availability and fixed commitments.
  byDay.forEach((list, d) => {
    const max = inputs.availability[d];
    // The race and fixed commitments happen whatever the availability says.
    const flexible = list.filter((w) => !w.fixed && w.kind !== "race");
    if (max === 0 && flexible.length)
      errors.push(`${WEEKDAYS[d]} is not available, but has ${flexible.map(label).join(", ")}.`);
    const total = list.filter((w) => w.kind !== "race").reduce((sum, w) => sum + minutes(w), 0);
    if (max > 0 && total > max * 1.1)
      errors.push(`${WEEKDAYS[d]} has ${Math.round(total)} min, more than the ${max} min available.`);
  });
  for (const f of inputs.fixed) {
    const date = addDays(week.weekStart, f.day);
    if (ctx.race && date > ctx.race.date) continue;
    const found = workouts.some(
      (w) => w.fixed && w.date === date && w.sport === f.sport && Math.abs(minutes(w) - f.minutes) <= 1,
    );
    if (!found)
      errors.push(`The fixed session "${f.title}" on ${WEEKDAYS[f.day]} (${f.minutes} min) is missing or was changed.`);
  }

  // Volume.
  const goalMin = goalWork.reduce((sum, w) => sum + minutes(w), 0);
  if (goalSport && week.targets.goalMin >= 30) {
    // In race week the race stands in for volume: only too much is a problem.
    // While recovering the cap can keep a week under target; only too much is a problem then.
    const low = week.raceWeek || ctx.injuryRunCapMin ? 0 : week.targets.goalMin * 0.85;
    if (goalMin < low || goalMin > week.targets.goalMin * 1.1) {
      errors.push(
        `${SPORT_LABELS[goalSport]} adds up to ${Math.round(goalMin)} min; the target is ${week.targets.goalMin} min (85–110%).`,
      );
    }
  }
  const totalMin = workouts.filter((w) => w.kind !== "race").reduce((sum, w) => sum + minutes(w), 0);
  if (totalMin > week.targets.totalMin * 1.1)
    errors.push(`The week adds up to ${Math.round(totalMin)} min, over the ${week.targets.totalMin} min target.`);
  const quality = goalWork.filter(isQuality);
  if (quality.length > week.targets.quality)
    errors.push(`${quality.length} quality sessions; at most ${week.targets.quality} this week.`);

  // Sports.
  const allowed = new Set<Sport>([
    ...(goalSport ? [goalSport] : []),
    ...inputs.support.map((s) => s.sport),
    ...inputs.fixed.map((f) => f.sport),
  ]);
  if (inputs.strength > 0) allowed.add("strength");
  if (inputs.mobility > 0) allowed.add("mindbody");
  for (const w of workouts)
    if (!allowed.has(w.sport)) errors.push(`${label(w)} is ${SPORT_LABELS[w.sport]}, which is not part of this plan.`);

  // Spacing.
  for (let d = 1; d < 7; d++) {
    const today = byDay[d].find((w) => isHardRun(w, goalSport));
    const yesterday = byDay[d - 1].find((w) => isHardRun(w, goalSport));
    if (today && yesterday)
      errors.push(
        `${WEEKDAYS[d - 1]} ${label(yesterday)} and ${WEEKDAYS[d]} ${label(today)} are hard runs on consecutive days.`,
      );
    const padel = byDay[d - 1].find((w) => w.sport === "racket" && w.intensity === "high");
    const after = byDay[d].find((w) => w.sport === goalSport && (isQuality(w) || w.kind === "long"));
    if (padel && after) warnings.push(`${label(after)} on ${WEEKDAYS[d]} comes the day after ${label(padel)}.`);
  }

  // Long session.
  const long = goalWork.filter((w) => w.kind === "long").sort((a, b) => minutes(b) - minutes(a))[0];
  const longShareMax = (params.longShareMax + 0.05) * 100;
  const longJump = params.longStepMin + 5;
  if (long && goalMin > 0) {
    const share = minutes(long) / goalMin;
    if (share * 100 > longShareMax + 1e-9)
      errors.push(
        `${label(long)} is ${Math.round(share * 100)}% of the week's ${goalSport ? SPORT_LABELS[goalSport].toLowerCase() : ""} time (at most ${Math.round(longShareMax)}%).`,
      );
    else if (share * 100 > longShareMax - 3)
      warnings.push(`${label(long)} is ${Math.round(share * 100)}% of the week's time.`);
    if (ctx.previousLongMin && minutes(long) - ctx.previousLongMin > longJump) {
      errors.push(
        `${label(long)} is ${Math.round(minutes(long) - ctx.previousLongMin)} min longer than last week's long session (at most +${longJump}).`,
      );
    }
  }

  // Recovering from an injury: no run beyond the cap, whatever the phase asks for.
  if (ctx.injuryRunCapMin) {
    for (const w of workouts.filter(
      (x) => x.sport === "running" && x.kind !== "race" && !x.fixed && minutes(x) > ctx.injuryRunCapMin!,
    )) {
      errors.push(
        `${label(w)} is ${Math.round(minutes(w))} min: while recovering from an injury a run can be at most ${ctx.injuryRunCapMin} min (10% over the longest of the last 30 days).`,
      );
    }
  }

  // At least one day off or very light.
  const restDay = byDay.some((list) => list.every((w) => w.intensity === "low" && minutes(w) <= 30));
  if (!restDay) errors.push("There is no rest day (a day with nothing longer than 30 min above easy).");

  // Taper before an A race.
  if (ctx.race?.priority === "A") {
    const race = ctx.race.date;
    for (const w of workouts) {
      const daysOut = daysBetween(w.date, race);
      if (daysOut <= 0 || daysOut > 10 || w.kind === "race") continue;
      const hard = mainSetMinutes(w, ["M", ...HIGH_ZONES]);
      if (hard > 20)
        errors.push(
          `${label(w)} has ${Math.round(hard)} min of hard work ${daysOut} days before the race (at most 20).`,
        );
      if (daysOut === 1 && (w.intensity === "high" || isQuality(w)))
        (w.fixed ? warnings : errors).push(`${label(w)} is hard the day before the race.`);
      if (w.sport === "racket" && daysOut <= 4)
        warnings.push(`${label(w)} is ${daysOut === 1 ? "the day" : `${daysOut} days`} before the race.`);
    }
    if (week.raceWeek && long && ctx.peakLongMin && minutes(long) > ctx.peakLongMin * 0.6) {
      errors.push(
        `${label(long)} is too long for race week (at most 60% of the longest, ${Math.round(ctx.peakLongMin * 0.6)} min).`,
      );
    }
  }

  // Daniels' limits on fast running per session, with floors so small weeks still get a workout.
  if (goalSport === "running") {
    for (const w of quality) {
      const limits: [string[], number, string][] = [
        [["I"], Math.max(12, goalMin * 0.08), "interval"],
        [["T"], Math.max(20, goalMin * 0.1), "threshold"],
        [["R"], Math.max(8, goalMin * 0.05), "repetition"],
      ];
      for (const [zones, max, name] of limits) {
        const at = mainSetMinutes(w, zones);
        if (at > max)
          errors.push(`${label(w)} has ${Math.round(at)} min at ${name} pace; at most ${Math.round(max)} this week.`);
      }
    }
  }

  // Steps must add up to the planned duration.
  for (const w of workouts) {
    if (!w.steps?.length || !w.durationS) continue;
    const s = stepsSeconds(w.steps, ctx.easySpeed ?? null);
    if (s > 0 && Math.abs(s - w.durationS) > w.durationS * 0.1)
      errors.push(`The steps of ${label(w)} add up to ${Math.round(s / 60)} min, not ${Math.round(w.durationS / 60)}.`);
  }

  // Intensity balance, with the same rule as the plan's intensity chart. Fixed commitments (a
  // padel match) and races are left out: the plan cannot change them.
  const { split } = intensityDistribution(
    workouts.map((w) => ({ ...w, seconds: w.durationS })),
    { includeFixed: false, includeRace: false },
  );
  const low = lowShare(split);
  if (low !== null && 1 - low > 1 - params.lowShare + 1e-9)
    warnings.push(
      `${Math.round((1 - low) * 100)}% of the endurance time is moderate or hard (aim for at most ${Math.round((1 - params.lowShare) * 100)}%).`,
    );

  return { errors, warnings };
}
