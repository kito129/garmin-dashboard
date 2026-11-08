import { addDays, todayLocal } from "../dates";
import { getDb, type Db } from "../db";
import { weekdayIndex } from "../metrics/load";
import type { FitnessSnapshot } from "../training/fitness";
import type { PlanInputs } from "../training/plan-schemas";
import { buildSkeleton, goalKind, type PlanGoal, type PlanSkeleton, type SkeletonWeek } from "../training/skeleton";
import { templateWeek, type TemplateContext } from "../training/templates";
import { type DraftWorkout, type Validation, validateWeek } from "../training/validate";
import { predictTime } from "../training/vdot";
import { expandSpec, type ZoneContext } from "../training/workout";
import { currentFitness } from "./fitness";
import { isEbike, sessionSeconds } from "../training/estimate";
import type { FixedSession } from "../training/plan-schemas";
import { currentInjury, toRiskActivity } from "./injuries";
import { learnHabits, longRunDay, preferencesFrom, TRACK_WEEKS } from "../training/habits";
import { runCapMinutes } from "../training/injury-risk";
import { trainingActivities } from "./training";
import { createPlan, getGoal, getPlan, type Goal, listWorkouts, type NewWorkout, type Plan, replaceWeek, updatePlan } from "./plans";

export type BuildRequest = { name: string; goalId: number | null; startDate: string; endDate: string; inputs: PlanInputs };

export function planGoalOf(goal: Goal | null): PlanGoal | null {
  if (!goal) return null;
  return {
    name: goal.name,
    sport: goal.sport as PlanGoal["sport"],
    eventDate: goal.eventDate,
    distanceM: goal.distanceM,
    elevGainM: goal.elevGainM,
    targetTimeS: goal.targetTimeS,
    priority: goal.priority,
  };
}

// Trail mode comes from the goal (enough climbing per km), so manual plans have it too.
export const planIsTrail = (plan: Pick<Plan, "goalId"> | null, db: Db = getDb()) =>
  goalKind(planGoalOf(plan?.goalId ? getGoal(plan.goalId, db) : null)).trail;

export function planZones(plan: Pick<Plan, "goalId"> | null, fitness: FitnessSnapshot, db: Db = getDb()): ZoneContext {
  return { paces: fitness.paces, hrBounds: fitness.zones?.hrBounds ?? null, trail: planIsTrail(plan, db) };
}

// How long the race should take: your target, else a VDOT prediction (on trails for the flat
// distance of equal effort), else a steady 10 km/h.
export function expectedRaceSeconds(goal: PlanGoal | null, fitness: FitnessSnapshot): number | null {
  if (!goal) return null;
  if (goal.targetTimeS) return goal.targetTimeS;
  if (!goal.distanceM) return null;
  if (goal.sport === "running" && fitness.vdot) {
    const { trail } = goalKind(goal);
    const effortM = trail ? goal.distanceM + (goal.elevGainM ?? 0) * 10 : goal.distanceM;
    return predictTime(fitness.vdot.value, effortM);
  }
  return goal.distanceM / (goal.sport === "cycling" ? 6.5 : 2.8);
}

export function previewPlan(req: BuildRequest, db: Db = getDb(), today = todayLocal()): { skeleton: PlanSkeleton; fitness: FitnessSnapshot } {
  const goal = req.goalId ? getGoal(req.goalId, db) : null;
  const fitness = currentFitness(today, db);
  return { skeleton: buildSkeleton({ goal: planGoalOf(goal), startDate: req.startDate, endDate: req.endDate, inputs: req.inputs, fitness }), fitness };
}

export function createBuiltPlan(req: BuildRequest, source: "template" | "ai", db: Db = getDb()): Plan {
  const { skeleton } = previewPlan(req, db);
  return createPlan({ name: req.name, goalId: req.goalId, startDate: req.startDate, endDate: req.endDate, source, inputs: req.inputs, skeleton }, db);
}

// Everything needed to (re)build one week of a generated plan.
export function weekContext(plan: Plan, weekStart: string, db: Db = getDb()) {
  const skeleton = plan.skeleton as PlanSkeleton;
  const inputs = plan.inputs as PlanInputs;
  const index = skeleton.weeks.findIndex((w) => w.weekStart === weekStart);
  if (index < 0) throw new Error(`Week ${weekStart} is not part of this plan`);
  const week = skeleton.weeks[index];
  const goal = planGoalOf(plan.goalId ? getGoal(plan.goalId, db) : null);
  const fitness = currentFitness(undefined, db);
  const { kind, trail } = goalKind(goal);
  const zones: ZoneContext = { paces: fitness.paces, hrBounds: fitness.zones?.hrBounds ?? null, trail };
  const existing = listWorkouts(plan.id, { from: weekStart, to: addDays(weekStart, 6) }, db);
  const kept = existing.filter((w) => w.source === "manual" || w.edited || w.fixed);
  const longOf = (from: string) =>
    Math.max(0, ...listWorkouts(plan.id, { from, to: addDays(from, 6) }, db).filter((w) => w.kind === "long").map((w) => (w.durationS ?? 0) / 60));
  const previous = skeleton.weeks[index - 1];
  // Set while an injury is active or returning.
  const injuryRunCapMin = currentInjury(db) ? runCapMinutes(trainingActivities(db).map(toRiskActivity), todayLocal()) : null;
  const peakLong = Math.max(0, ...skeleton.weeks.slice(0, index).map((w) => longOf(w.weekStart)));
  const template: TemplateContext = {
    inputs,
    goal,
    kind,
    goalSport: skeleton.goalSport,
    trail,
    raceTimeS: expectedRaceSeconds(goal, fitness),
    injuryRunCapMin,
    placed: kept.map((w) => ({ date: w.date, sport: w.sport, kind: w.kind, title: w.title, durationS: w.durationS, intensity: w.intensity, fixed: w.fixed, spec: w.spec, steps: w.steps })),
  };
  return {
    plan,
    skeleton,
    index,
    week,
    inputs,
    goal,
    fitness,
    zones,
    template,
    previousLongMin: previous && !week.cutback && week.phase !== "taper" ? longOf(previous.weekStart) || null : null,
    peakLongMin: peakLong || null,
    injuryRunCapMin,
  };
}

export type WeekContext = ReturnType<typeof weekContext>;

export function draftToWorkout(d: DraftWorkout, source: "template" | "ai", zones: ZoneContext): NewWorkout {
  return {
    date: d.date,
    sport: d.sport,
    kind: d.kind,
    title: d.title.slice(0, 80),
    description: d.description?.slice(0, 1000) ?? null,
    spec: d.spec ?? null,
    steps: d.spec ? expandSpec(d.spec, zones) : null,
    durationS: d.durationS,
    intensity: d.intensity,
    fixed: d.fixed,
    status: "planned",
    source,
  };
}

export function validateDrafts(drafts: DraftWorkout[], c: WeekContext): Validation {
  return validateWeek([...(c.template.placed ?? []), ...drafts], {
    week: c.week,
    inputs: c.inputs,
    goalSport: c.skeleton.goalSport,
    previousLongMin: c.previousLongMin,
    peakLongMin: c.peakLongMin,
    injuryRunCapMin: c.injuryRunCapMin,
    race: c.goal ? { date: c.goal.eventDate, priority: c.goal.priority } : null,
  });
}

// Saves a week's new workouts and records how it was made (and what is still wrong with it).
export function saveWeek(c: WeekContext, drafts: DraftWorkout[], gen: SkeletonWeek["gen"], violations: string[], db: Db = getDb()) {
  replaceWeek(c.plan.id, c.week.weekStart, drafts.map((d) => draftToWorkout(d, gen === "ai" ? "ai" : "template", c.zones)), db);
  const fresh = getPlan(c.plan.id, db)!;
  const skeleton = fresh.skeleton as PlanSkeleton;
  skeleton.weeks[c.index] = { ...skeleton.weeks[c.index], gen, violations: violations.length ? violations : undefined };
  updatePlan(c.plan.id, { skeleton }, db);
}

export function fillWeekFromTemplate(planId: number, weekStart: string, db: Db = getDb()): Validation {
  const c = weekContext(getPlan(planId, db)!, weekStart, db);
  const drafts = templateWeek(c.week, c.template);
  const result = validateDrafts(drafts, c);
  saveWeek(c, drafts, "template", result.errors, db);
  return result;
}

// Fills the given weeks (all by default) in order, since each week looks at the one before.
export function fillPlanFromTemplate(planId: number, db: Db = getDb(), weeks?: string[]): { weeks: number; errors: number } {
  const plan = getPlan(planId, db);
  if (!plan?.skeleton) throw new Error("This plan has no skeleton to fill");
  let errors = 0;
  const todo = (plan.skeleton as PlanSkeleton).weeks.filter((w) => !weeks || weeks.includes(w.weekStart));
  for (const w of todo) errors += fillWeekFromTemplate(planId, w.weekStart, db).errors.length;
  return { weeks: todo.length, errors };
}

const SUGGEST_WEEKS = 8;
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

// Sensible starting answers for the plan builder, read from the last eight weeks: padel on the
// days you usually play becomes a fixed commitment, regular rides or swims become supporting sports.
export function suggestInputs(db: Db = getDb(), today = todayLocal()): PlanInputs {
  const from = addDays(today, -SUGGEST_WEEKS * 7);
  const recent = trainingActivities(db).filter((a) => a.startLocal.slice(0, 10) >= from && a.startLocal.slice(0, 10) <= today);
  const perWeek = (list: unknown[]) => list.length / SUGGEST_WEEKS;

  const fixed: FixedSession[] = [];
  const racket = recent.filter((a) => a.sport === "racket");
  for (let day = 0; day < 7; day++) {
    const sessions = racket.filter((a) => weekdayIndex(a.startLocal.slice(0, 10)) === day);
    if (sessions.length >= 3) {
      const minutes = Math.round(median(sessions.map((a) => (sessionSeconds(a) ?? 5400) / 60)) / 5) * 5;
      fixed.push({ day, sport: "racket", kind: "match", title: "Padel", minutes: Math.min(300, Math.max(10, minutes)), intensity: "high" });
    }
  }

  const support: PlanInputs["support"] = [];
  for (const sport of ["cycling", "swimming", "hiking"] as const) {
    const n = perWeek(recent.filter((a) => a.sport === sport && !isEbike(a.typeKey)));
    if (n >= 0.5) support.push({ sport, sessionsPerWeek: Math.max(1, Math.round(n)) });
  }

  const availability = [60, 90, 60, 90, 60, 150, 180];
  for (const f of fixed) availability[f.day] = Math.max(availability[f.day], f.minutes + 45);

  return {
    availability,
    longDay: longRunDay(trainingActivities(db), today),
    support,
    strength: Math.max(1, Math.min(3, Math.round(perWeek(recent.filter((a) => a.sport === "strength"))))),
    mobility: Math.min(5, Math.round(perWeek(recent.filter((a) => a.sport === "mindbody")))),
    fixed,
    constraints: "",
    // Where you usually train, from the last 16 weeks: the track days, the pool days, the mountain day.
    preferences: preferencesFrom(learnHabits(trainingActivities(db), today), learnHabits(trainingActivities(db), today, TRACK_WEEKS)),
  };
}
