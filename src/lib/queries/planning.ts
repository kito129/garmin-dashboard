import { addDays } from "../dates";
import { getDb, type Db } from "../db";
import { periodStart } from "../metrics/load";
import { type WeekSummary, weekSummary, type WorkoutState, workoutState } from "../training/compliance";
import { calibrate, estimateLoad, type Intensity, intensityOf, sessionSeconds } from "../training/estimate";
import { matchWorkouts } from "../training/match";
import type { WorkoutInput } from "../training/plan-schemas";
import { expandSpec } from "../training/workout";
import { currentFitness } from "./fitness";
import { type Goal, getActivePlan, listGoals, listPlans, listWorkouts, type Plan, type PlannedWorkout } from "./plans";
import { type TrainingActivity, trainingActivities } from "./training";

export type PlanningOverview = { active: Plan | null; plans: Plan[]; goals: Goal[] };

export function planningOverview(db: Db = getDb()): PlanningOverview {
  return { active: getActivePlan(db), plans: listPlans(db), goals: listGoals(db) };
}

// A workout written as a spec gets its steps (with today's paces and zones) and duration.
export function resolveWorkout<T extends Partial<WorkoutInput>>(input: T, db: Db = getDb()): T & Partial<Pick<WorkoutInput, "steps" | "durationS">> {
  if (!input.spec || input.steps) return input;
  const fitness = currentFitness(undefined, db);
  return {
    ...input,
    steps: expandSpec(input.spec, { paces: fitness.paces, hrBounds: fitness.zones?.hrBounds ?? null }),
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

export function planWeek(planId: number, start: string, today: string, db: Db = getDb()): PlanWeek {
  const weekStart = periodStart(start, "week");
  const weekEnd = addDays(weekStart, 6);
  const workouts = listWorkouts(planId, { from: weekStart, to: weekEnd }, db);
  const all = trainingActivities(db);
  const inWeek = all.filter((a) => a.startLocal.slice(0, 10) >= weekStart && a.startLocal.slice(0, 10) <= weekEnd);
  const activities = inWeek.map(toWeekActivity);
  const forMatch = inWeek.map((a) => ({ id: a.id, date: a.startLocal.slice(0, 10), startUtc: a.startUtc, sport: a.sport, seconds: sessionSeconds(a), trainingLoad: a.trainingLoad }));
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
