import { addDays } from "../dates";
import { getDb, type Db } from "../db";
import { type ProjectedDay, periodStart, projectLoadSeries } from "../metrics/load";
import type { WorkoutState } from "../training/compliance";
import { calibrate, estimateLoad, type Intensity, sessionSeconds } from "../training/estimate";
import { type EvalActivity, type EvalHints, planEvaluator, type TallyWithRates, withRates } from "../training/evaluate";
import { actualIntensity, type Execution } from "../training/execution";
import type { Match } from "../training/match";
import { type PlanSummary, summarizePlan } from "../training/plan-summary";
import type { PlanSkeleton } from "../training/skeleton";
import type { PlanInputs, WorkoutInput } from "../training/plan-schemas";
import { expandSpec } from "../training/workout";
import { planZones } from "./plan-builder";
import { currentFitness } from "./fitness";
import {
  type Goal,
  getActivePlan,
  getGoal,
  getPlan,
  listGoals,
  listPlans,
  listWorkouts,
  type Plan,
  type PlannedWorkout,
} from "./plans";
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
  // Set when the activity counts toward another week, linked by hand to a workout there.
  countsToward?: string;
};

export type WeekWorkout = PlannedWorkout & {
  state: WorkoutState;
  estLoad: number | null;
  // Done by an activity of another sport.
  substitute: boolean;
  execution: Execution | null;
  match: (Omit<Match, "plannedId"> & { activity: WeekActivity }) | null;
};

export type PlanWeek = {
  weekStart: string;
  weekEnd: string;
  days: { date: string; workouts: WeekWorkout[]; unplanned: WeekActivity[] }[];
  // The whole week, and only the workouts due so far.
  summary: TallyWithRates;
  due: TallyWithRates;
};

const toWeekActivity = (a: EvalActivity, countsToward?: string): WeekActivity => ({
  id: a.id,
  name: a.name ?? null,
  typeKey: a.typeKey ?? "",
  sport: a.sport,
  date: a.date,
  seconds: a.seconds,
  distanceM: a.distanceM ?? null,
  trainingLoad: a.trainingLoad ?? null,
  intensity: actualIntensity(a),
  ...(countsToward ? { countsToward } : {}),
});

// What matching, scoring and the week sums need to know about an activity.
export const toEvalActivity = (a: TrainingActivity): EvalActivity => ({
  id: a.id,
  name: a.name,
  date: a.startLocal.slice(0, 10),
  startUtc: a.startUtc,
  sport: a.sport,
  typeKey: a.typeKey,
  seconds: sessionSeconds(a),
  distanceM: a.distanceM,
  elevGainM: a.elevGainM,
  trainingLoad: a.trainingLoad,
  teLabel: a.teLabel,
  zoneS: a.zoneS,
});

// What the plan's skeleton says about each week that the workouts do not.
function planHints(plan: Plan | null): (weekStart: string) => EvalHints {
  const skeleton = plan?.skeleton as PlanSkeleton | null;
  const byWeek = new Map(skeleton?.weeks.map((w) => [w.weekStart, w]));
  return (weekStart) => ({
    trail: byWeek.get(weekStart)?.goal?.trail ?? skeleton?.trail ?? false,
    longClimbM: byWeek.get(weekStart)?.targets.longClimbM ?? null,
  });
}

// The whole plan and every activity, loaded and calibrated once.
function loadEvaluator(planId: number, today: string, db: Db) {
  const plan = getPlan(planId, db);
  const all = trainingActivities(db);
  const calibration = calibrate(all);
  const workouts = listWorkouts(planId, {}, db);
  const evaluator = planEvaluator({
    workouts,
    activities: all.map(toEvalActivity),
    calibration,
    today,
    hints: planHints(plan),
  });
  return { plan, workouts, evaluator };
}

export function planWeek(planId: number, start: string, today: string, db: Db = getDb()): PlanWeek {
  const weekStart = periodStart(start, "week");
  const weekEnd = addDays(weekStart, 6);
  const { workouts, evaluator } = loadEvaluator(planId, today, db);
  const ev = evaluator.week(weekStart);
  const outcomeOf = new Map(ev.outcomes.map((o) => [o.plannedId, o]));
  const elsewhere = new Map(ev.claimedElsewhere.map((c) => [c.activityId, c.weekStart]));
  const inWeek = workouts.filter((w) => w.date >= weekStart && w.date <= weekEnd);

  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).map((date) => ({
    date,
    workouts: inWeek
      .filter((w) => w.date === date)
      .map((w): WeekWorkout => {
        const o = outcomeOf.get(w.id)!;
        const activity = o.match ? evaluator.activity(o.match.activityId) : undefined;
        return {
          ...w,
          state: o.state,
          estLoad: o.estLoad,
          substitute: o.substitute,
          execution: o.execution,
          match: o.match && activity ? { ...o.match, activity: toWeekActivity(activity) } : null,
        };
      }),
    // Activities of the day that matched nothing here: unplanned extras, or done for another week.
    unplanned: [
      ...ev.pool.filter((a) => a.date === date && ev.unplanned.includes(a.id)).map((a) => toWeekActivity(a)),
      ...ev.claimedElsewhere.flatMap((c) => {
        const a = evaluator.activity(c.activityId);
        return a && a.date === date ? [toWeekActivity(a, elsewhere.get(a.id))] : [];
      }),
    ],
  }));

  return { weekStart, weekEnd, days, summary: withRates(ev.week), due: withRates(ev.due) };
}

export type PlanProjection = {
  days: ProjectedDay[];
  until: string;
  raceDay: ProjectedDay | null;
  lastPlanned: string | null;
};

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
  const { plan, workouts, evaluator } = loadEvaluator(planId, today, db);
  if (!plan) return null;
  const goal = plan.goalId ? getGoal(plan.goalId, db) : null;
  return summarizePlan({
    startDate: plan.startDate,
    endDate: plan.endDate,
    skeleton: plan.skeleton as PlanSkeleton | null,
    raceDate: goal?.eventDate ?? null,
    workouts,
    evaluator,
    params: (plan.inputs as PlanInputs | null)?.params,
  });
}
