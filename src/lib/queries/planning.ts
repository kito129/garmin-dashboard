import { addDays } from "../dates";
import { getDb, type Db } from "../db";
import { type ProjectedDay, periodStart, projectLoadSeries } from "../metrics/load";
import { type ActivityForSummary, type WeekSummary, weekSummary, type WorkoutState, workoutState } from "../training/compliance";
import { calibrate, estimateLoad, type Intensity, intensityOf, sessionSeconds } from "../training/estimate";
import { matchWorkouts } from "../training/match";
import { type PlanSummary, summarizePlan } from "../training/plan-summary";
import type { PlanSkeleton } from "../training/skeleton";
import type { WorkoutInput } from "../training/plan-schemas";
import { expandSpec } from "../training/workout";
import { planZones } from "./plan-builder";
import { currentFitness } from "./fitness";
import { type Goal, getActivePlan, getGoal, getPlan, listGoals, listPlans, listWorkouts, type Plan, type PlannedWorkout } from "./plans";
import { type TrainingActivity, trainingActivities } from "./training";

export type PlanningOverview = { active: Plan | null; plans: Plan[]; goals: Goal[] };

export function planningOverview(db: Db = getDb()): PlanningOverview {
  return { active: getActivePlan(db), plans: listPlans(db), goals: listGoals(db) };
}

// A workout written as a spec gets its steps (with today's paces and zones) and duration.
export function resolveWorkout<T extends Partial<WorkoutInput>>(
  input: T,
  plan: Pick<Plan, "goalId"> | null,
  db: Db = getDb(),
): T & Partial<Pick<WorkoutInput, "steps" | "durationS">> {
  if (!input.spec || input.steps) return input;
  return {
    ...input,
    steps: expandSpec(input.spec, planZones(plan, currentFitness(undefined, db), db)),
    durationS: input.durationS ?? input.spec.min * 60,
  };
}

export type WeekActivity = {
  id: number;
  name: string | null;
  typeKey: string;
  sport: TrainingActivity["sport"];
  date: string;
  seconds: number | null;
  distanceM: number | null;
  trainingLoad: number | null;
  intensity: Intensity | null;
};

export type WeekWorkout = PlannedWorkout & {
  state: WorkoutState;
  estLoad: number | null;
  match: { activity: WeekActivity; shiftDays: number; manual: boolean } | null;
};

export type PlanWeek = {
  weekStart: string;
  weekEnd: string;
  days: { date: string; workouts: WeekWorkout[]; unplanned: WeekActivity[] }[];
  summary: WeekSummary;
};

const toWeekActivity = (a: TrainingActivity): WeekActivity => ({
  id: a.id,
  name: a.name,
  typeKey: a.typeKey,
  sport: a.sport,
  date: a.startLocal.slice(0, 10),
  seconds: sessionSeconds(a),
  distanceM: a.distanceM,
  trainingLoad: a.trainingLoad,
  intensity: intensityOf(a.teLabel),
});

// What matching and the week sums need to know about an activity.
const toMatchActivity = (a: TrainingActivity): ActivityForSummary => ({
  id: a.id,
  date: a.startLocal.slice(0, 10),
  startUtc: a.startUtc,
  sport: a.sport,
  seconds: sessionSeconds(a),
  trainingLoad: a.trainingLoad,
});

export function planWeek(planId: number, start: string, today: string, db: Db = getDb()): PlanWeek {
  const weekStart = periodStart(start, "week");
  const weekEnd = addDays(weekStart, 6);
  const workouts = listWorkouts(planId, { from: weekStart, to: weekEnd }, db);
  const all = trainingActivities(db);
  const inWeek = all.filter((a) => a.startLocal.slice(0, 10) >= weekStart && a.startLocal.slice(0, 10) <= weekEnd);
  const activities = inWeek.map(toWeekActivity);
  const forMatch = inWeek.map(toMatchActivity);
  const { matches, unplanned } = matchWorkouts(workouts, forMatch, today);
  const calibration = calibrate(all);
  const byId = new Map(activities.map((a) => [a.id, a]));
  const matchOf = new Map(matches.map((m) => [m.plannedId, m]));

  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).map((date) => ({
    date,
    workouts: workouts
      .filter((w) => w.date === date)
      .map((w): WeekWorkout => {
        const m = matchOf.get(w.id);
        const activity = m ? byId.get(m.activityId)! : null;
        return {
          ...w,
          state: workoutState(w, activity?.seconds, Boolean(m), today),
          estLoad: w.durationS ? estimateLoad(w.sport, w.intensity, w.durationS, calibration) : null,
          match: m && activity ? { activity, shiftDays: m.shiftDays, manual: m.manual } : null,
        };
      }),
    unplanned: activities.filter((a) => a.date === date && unplanned.includes(a.id)),
  }));

  return { weekStart, weekEnd, days, summary: weekSummary(workouts, forMatch, matches, calibration) };
}

export type PlanProjection = { days: ProjectedDay[]; until: string; raceDay: ProjectedDay | null; lastPlanned: string | null };

// Fitness, fatigue and form from six weeks ago to the end of the plan, with planned load estimated
// from your own history after today. Race-day numbers only when the race falls within the plan.
export function planProjection(planId: number, today: string, db: Db = getDb()): PlanProjection | null {
  const plan = getPlan(planId, db);
  if (!plan) return null;
  const goal = plan.goalId ? getGoal(plan.goalId, db) : null;
  const until = plan.endDate > today ? plan.endDate : today;
  const all = trainingActivities(db);
  const calibration = calibrate(all);
  const planned = listWorkouts(planId, { from: addDays(today, 1), to: until }, db)
    .filter((w) => w.status === "planned" && w.durationS)
    .map((w) => ({ date: w.date, load: estimateLoad(w.sport, w.intensity, w.durationS!, calibration) }));
  const days = projectLoadSeries(all, planned, today, until).filter((d) => d.date >= addDays(today, -42));
  const raceDay = goal && goal.eventDate <= until ? (days.find((d) => d.date === goal.eventDate) ?? null) : null;
  return { days, until, raceDay, lastPlanned: planned.at(-1)?.date ?? null };
}

// Every week of the plan summed up. Everything is loaded and calibrated once, then matched week by
// week with the same functions as planWeek, so the two agree.
export function planSummary(planId: number, today: string, db: Db = getDb()): PlanSummary | null {
  const plan = getPlan(planId, db);
  if (!plan) return null;
  const goal = plan.goalId ? getGoal(plan.goalId, db) : null;
  const all = trainingActivities(db);
  return summarizePlan({
    startDate: plan.startDate,
    endDate: plan.endDate,
    skeleton: plan.skeleton as PlanSkeleton | null,
    raceDate: goal?.eventDate ?? null,
    workouts: listWorkouts(planId, {}, db),
    activities: all.map(toMatchActivity),
    calibration: calibrate(all),
    today,
  });
}
