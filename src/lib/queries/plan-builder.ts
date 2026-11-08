import { addDays, daysBetween, todayLocal } from "../dates";
import { getDb, type Db } from "../db";
import { periodStart, weekdayIndex } from "../metrics/load";
import { median } from "../metrics/stats";
import type { FitnessSnapshot } from "../training/fitness";
import type { PlanInputs } from "../training/plan-schemas";
import { buildSeason, type SeasonGoal } from "../training/season";
import { buildSkeleton, goalKind, type PlanGoal, type PlanSkeleton, type SkeletonWeek } from "../training/skeleton";
import { templateWeek, type TemplateContext } from "../training/templates";
import { type DraftWorkout, type Validation, validateWeek } from "../training/validate";
import { predictTime } from "../training/vdot";
import { expandSpec, type ZoneContext } from "../training/workout";
import { currentFitness } from "./fitness";
import { isEbike, sessionSeconds } from "../training/estimate";
import type { FixedSession } from "../training/plan-schemas";
import { currentInjury } from "./injuries";
import { modelFor, resolveParams } from "../training/plan-params";
import { type RationaleBase, type WorkoutRationale, workoutRationale } from "../training/rationale";
import { learnHabits, longRunDay, preferencesFrom, TRACK_WEEKS } from "../training/habits";
import { runCapMinutes } from "../training/injury-risk";
import { trainingActivities } from "./training";
import {
  createPlan,
  deleteGeneratedAfter,
  getGoal,
  getPlan,
  type Goal,
  listWorkouts,
  type NewWorkout,
  type Plan,
  replaceWeek,
  updatePlan,
} from "./plans";

export type BuildRequest = {
  name: string;
  goalId: number | null;
  startDate: string;
  endDate: string;
  inputs: PlanInputs;
};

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

// The goals of a season as the skeleton reads them; ones that no longer exist are left out.
function seasonGoals(ids: number[], db: Db): SeasonGoal[] {
  return ids.flatMap((id) => {
    const goal = getGoal(id, db);
    return goal ? [{ ...planGoalOf(goal)!, id: goal.id }] : [];
  });
}

// The race a season works toward first: the goal of its first week that is not a recovery.
const nextRaceId = (skeleton: PlanSkeleton) =>
  skeleton.weeks.find((w) => !w.recovery && w.goal?.goalId)?.goal?.goalId ?? null;

const endOfLastWeek = (skeleton: PlanSkeleton, fallback: string) => {
  const last = skeleton.weeks.at(-1);
  return last ? addDays(last.weekStart, 6) : fallback;
};

export function previewPlan(
  req: BuildRequest,
  db: Db = getDb(),
  today = todayLocal(),
): { skeleton: PlanSkeleton; fitness: FitnessSnapshot } {
  const fitness = currentFitness(today, db);
  const injured = Boolean(currentInjury(db));
  if (req.inputs.goalIds?.length) {
    const goals = seasonGoals(req.inputs.goalIds, db);
    return {
      skeleton: buildSeason({ goals, startDate: req.startDate, inputs: req.inputs, fitness, injured }),
      fitness,
    };
  }
  const goal = planGoalOf(req.goalId ? getGoal(req.goalId, db) : null);
  const model = modelFor(req.inputs.model, goalKind(goal), { injured });
  const params = resolveParams(model, req.inputs.params);
  const { startDate, endDate, inputs } = req;
  return { skeleton: buildSkeleton({ goal, startDate, endDate, inputs, fitness, model, params }), fitness };
}

export function createBuiltPlan(req: BuildRequest, source: "template" | "ai", db: Db = getDb()): Plan {
  const { skeleton } = previewPlan(req, db);
  // A season runs to a week after its last race, whatever end date the form had.
  const endDate = req.inputs.goalIds?.length ? endOfLastWeek(skeleton, req.endDate) : req.endDate;
  const goalId = req.inputs.goalIds?.length ? (nextRaceId(skeleton) ?? req.goalId) : req.goalId;
  return createPlan(
    { name: req.name, goalId, startDate: req.startDate, endDate, source, inputs: req.inputs, skeleton },
    db,
  );
}

// Turns a plan toward one race into a season over several: weeks up to this one stay as they are,
// the following ones are rebuilt from templates (the ones you edited or wrote are kept).
export function convertToSeason(planId: number, goalIds: number[], db: Db = getDb(), today = todayLocal()): Plan {
  const plan = getPlan(planId, db);
  if (!plan?.skeleton) throw new Error("Only a generated plan can become a season");
  const old = plan.skeleton as PlanSkeleton;
  const inputs: PlanInputs = { ...(plan.inputs as PlanInputs), goalIds };
  const goals = seasonGoals(goalIds, db).filter((g) => g.eventDate >= today);
  if (!goals.length) throw new Error("Choose at least one goal that is still ahead");
  const nextWeek = addDays(periodStart(today, "week"), 7);
  const fitness = currentFitness(today, db);
  // The season carries on from the last full week of the plan, not from the volume it started at.
  const lastFull = old.weeks
    .filter((w) => w.weekStart < nextWeek && !w.cutback && !w.recovery && w.phase !== "taper")
    .at(-1);
  const carry = lastFull ? { mainMin: lastFull.targets.goalMin, longMin: lastFull.targets.longMin } : undefined;
  const injured = Boolean(currentInjury(db));
  const season = buildSeason({ goals, startDate: nextWeek, inputs, fitness, carry, injured });

  // What has happened stays; it is shown as working toward the race it was built for.
  const planGoal = plan.goalId ? getGoal(plan.goalId, db) : null;
  const past = old.weeks
    .filter((w) => w.weekStart < nextWeek)
    .map((w): SkeletonWeek =>
      planGoal && !w.goal
        ? {
            ...w,
            goal: {
              goalId: planGoal.id,
              name: planGoal.name,
              eventDate: planGoal.eventDate,
              sport: old.goalSport,
              ...goalKind(planGoalOf(planGoal)),
            },
          }
        : w,
    );
  const weeks = [...past, ...season.weeks].map((w, i) => ({ ...w, index: i + 1 }));
  const skeleton: PlanSkeleton = { ...season, weeks };
  // The plan's goal is the race the season works toward first, not whichever id came first.
  const endDate = endOfLastWeek(skeleton, plan.endDate);
  updatePlan(planId, { inputs, skeleton, endDate, goalId: nextRaceId(season) ?? plan.goalId }, db);
  // Generated workouts beyond the new end are left from the old plan: remove them.
  deleteGeneratedAfter(planId, endDate, db);
  fillPlanFromTemplate(
    planId,
    db,
    season.weeks.map((w) => w.weekStart),
  );
  return getPlan(planId, db)!;
}

// Changes the training model or its numbers from a week on: the plan is rebuilt from its start with
// the new numbers, so the phases stay where they were, and only the weeks from `fromDate` on are
// replaced (and refilled from templates, keeping what you wrote or edited).
export function retunePlan(
  planId: number,
  fromDate: string,
  change: Pick<PlanInputs, "model" | "params">,
  db: Db = getDb(),
  today = todayLocal(),
): Plan {
  const plan = getPlan(planId, db);
  if (!plan?.skeleton) throw new Error("Only a generated plan can be retuned");
  const old = plan.skeleton as PlanSkeleton;
  const prev = plan.inputs as PlanInputs;
  const inputs: PlanInputs = {
    ...prev,
    model: change.model ?? prev.model,
    params: { ...prev.params, ...change.params },
  };
  // The current week has days already done: a retune starts next Monday at the earliest.
  const nextWeek = addDays(periodStart(today, "week"), 7);
  const fromWeek = periodStart(fromDate, "week") > nextWeek ? periodStart(fromDate, "week") : nextWeek;
  const fitness = currentFitness(today, db);
  const injured = Boolean(currentInjury(db));
  // Rebuilt from the plan's own first week, so the volume ramps as it did, not from today's form.
  const first = old.weeks[0];
  const carry = first ? { mainMin: first.targets.goalMin, longMin: 0 } : undefined;
  let fresh: PlanSkeleton;
  if (inputs.goalIds?.length) {
    const goals = seasonGoals(inputs.goalIds, db);
    fresh = buildSeason({ goals, startDate: plan.startDate, inputs, fitness, injured, carry });
  } else {
    const goal = planGoalOf(plan.goalId ? getGoal(plan.goalId, db) : null);
    const model = modelFor(inputs.model, goalKind(goal), { injured });
    const params = resolveParams(model, inputs.params);
    const { startDate, endDate } = plan;
    fresh = buildSkeleton({ goal, startDate, endDate, inputs, fitness, model, params, carry });
  }
  const later = fresh.weeks.filter((w) => w.weekStart >= fromWeek);
  const weeks = [...old.weeks.filter((w) => w.weekStart < fromWeek), ...later].map((w, i) => ({ ...w, index: i + 1 }));
  updatePlan(planId, { inputs, skeleton: { ...old, weeks } }, db);
  fillPlanFromTemplate(
    planId,
    db,
    later.map((w) => w.weekStart),
  );
  return getPlan(planId, db)!;
}

// Everything needed to (re)build one week of a generated plan.
export function weekContext(plan: Plan, weekStart: string, db: Db = getDb()) {
  const skeleton = plan.skeleton as PlanSkeleton;
  const inputs = plan.inputs as PlanInputs;
  const index = skeleton.weeks.findIndex((w) => w.weekStart === weekStart);
  if (index < 0) throw new Error(`Week ${weekStart} is not part of this plan`);
  const week = skeleton.weeks[index];
  // In a season each week works toward its own race.
  const goalId = week.goal?.goalId ?? plan.goalId;
  const goal = planGoalOf(goalId ? getGoal(goalId, db) : null);
  const fitness = currentFitness(undefined, db);
  const { kind, trail } = goalKind(goal);
  // In a season the sport can change from one race to the next.
  // Weeks saved before seasons recorded the sport have no `sport`: they keep the plan's.
  const goalSport = week.goal?.sport !== undefined ? week.goal.sport : skeleton.goalSport;
  const zones: ZoneContext = { paces: fitness.paces, hrBounds: fitness.zones?.hrBounds ?? null, trail };
  const existing = listWorkouts(plan.id, { from: weekStart, to: addDays(weekStart, 6) }, db);
  const kept = existing.filter((w) => w.source === "manual" || w.edited || w.fixed);
  const longOf = (from: string) =>
    Math.max(
      0,
      ...listWorkouts(plan.id, { from, to: addDays(from, 6) }, db)
        .filter((w) => w.kind === "long")
        .map((w) => (w.durationS ?? 0) / 60),
    );
  // The last full week of the same race: not an easier, recovery or taper week, whose long session
  // is smaller on purpose and would make the next one look like a jump.
  const sameRace = (w: SkeletonWeek) => (w.goal?.goalId ?? null) === (week.goal?.goalId ?? null);
  const previous = skeleton.weeks
    .slice(0, index)
    .reverse()
    .find((w) => sameRace(w) && !w.cutback && !w.recovery && w.phase !== "taper");
  // Set while an injury is active or returning.
  const injury = currentInjury(db);
  const injuryRunCapMin = injury ? runCapMinutes(trainingActivities(db), todayLocal()) : null;
  const peakLong = Math.max(
    0,
    ...skeleton.weeks
      .slice(0, index)
      .filter(sameRace)
      .map((w) => longOf(w.weekStart)),
  );
  // The numbers of the training model the week was built with.
  const params = resolveParams(week.model ?? "classic", inputs.params);
  const template: TemplateContext = {
    inputs,
    goal,
    kind,
    goalSport,
    trail,
    raceTimeS: expectedRaceSeconds(goal, fitness),
    injuryRunCapMin,
    qualityStyle: params.qualityStyle,
    placed: kept.map((w) => ({
      date: w.date,
      sport: w.sport,
      kind: w.kind,
      title: w.title,
      durationS: w.durationS,
      intensity: w.intensity,
      fixed: w.fixed,
      spec: w.spec,
      steps: w.steps,
    })),
  };
  return {
    plan,
    skeleton,
    goalSport,
    index,
    week,
    inputs,
    goal,
    fitness,
    zones,
    template,
    previousLongMin:
      previous && !week.cutback && !week.recovery && week.phase !== "taper" ? longOf(previous.weekStart) || null : null,
    peakLongMin: peakLong || null,
    injuryRunCapMin,
    injury,
    params,
  };
}

export type WeekContext = ReturnType<typeof weekContext>;

export function draftToWorkout(
  d: DraftWorkout,
  source: "template" | "ai",
  zones: ZoneContext,
  rationale: WorkoutRationale | null = null,
): NewWorkout {
  return {
    rationale,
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
    goalSport: c.goalSport,
    previousLongMin: c.previousLongMin,
    peakLongMin: c.peakLongMin,
    injuryRunCapMin: c.injuryRunCapMin,
    params: c.params,
    race: c.goal ? { date: c.goal.eventDate, priority: c.goal.priority } : null,
  });
}

// Saves a week's new workouts and records how it was made (and what is still wrong with it).
// What a week knows when its sessions are written, for their rationale.
function rationaleBase(c: WeekContext): RationaleBase {
  const weeks = c.skeleton.weeks;
  const raceDate = c.goal?.eventDate ?? null;
  const injury = c.injury;
  return {
    phase: c.week.phase,
    week: { index: c.week.index, of: weeks.length },
    race:
      c.goal && raceDate && raceDate >= c.week.weekStart
        ? { name: c.goal.name, weeksTo: Math.max(0, Math.round(daysBetween(c.week.weekStart, raceDate) / 7)) }
        : null,
    model: c.week.model ?? "classic",
    lowShare: c.params.lowShare,
    load: c.fitness.load,
    hrvStatus: c.fitness.hrv?.status ?? null,
    injury: injury
      ? `${injury.side && injury.side !== "both" ? `${injury.side} ` : ""}${injury.area}: ${injury.kind}`
      : null,
    runCapMin: c.injuryRunCapMin,
    longTargetMin: c.week.targets.longMin || null,
    longClimbM: c.week.targets.longClimbM,
  };
}

export function saveWeek(
  c: WeekContext,
  drafts: DraftWorkout[],
  gen: SkeletonWeek["gen"],
  violations: string[],
  db: Db = getDb(),
  // The AI's one sentence on the week's focus.
  note: string | null = null,
) {
  const base = rationaleBase(c);
  const source = gen === "ai" ? "ai" : "template";
  replaceWeek(
    c.plan.id,
    c.week.weekStart,
    drafts.map((d) => draftToWorkout(d, source, c.zones, workoutRationale(d, base))),
    db,
  );
  const fresh = getPlan(c.plan.id, db)!;
  const skeleton = fresh.skeleton as PlanSkeleton;
  skeleton.weeks[c.index] = {
    ...skeleton.weeks[c.index],
    gen,
    violations: violations.length ? violations : undefined,
    note: note ?? undefined,
  };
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
export function fillPlanFromTemplate(
  planId: number,
  db: Db = getDb(),
  weeks?: string[],
): { weeks: number; errors: number } {
  const plan = getPlan(planId, db);
  if (!plan?.skeleton) throw new Error("This plan has no skeleton to fill");
  let errors = 0;
  const todo = (plan.skeleton as PlanSkeleton).weeks.filter((w) => !weeks || weeks.includes(w.weekStart));
  for (const w of todo) errors += fillWeekFromTemplate(planId, w.weekStart, db).errors.length;
  return { weeks: todo.length, errors };
}

const SUGGEST_WEEKS = 8;

// Sensible starting answers for the plan builder, read from the last eight weeks: padel on the
// days you usually play becomes a fixed commitment, regular rides or swims become supporting sports.
export function suggestInputs(db: Db = getDb(), today = todayLocal()): PlanInputs {
  const from = addDays(today, -SUGGEST_WEEKS * 7);
  const all = trainingActivities(db);
  const recent = all.filter((a) => a.startLocal.slice(0, 10) >= from && a.startLocal.slice(0, 10) <= today);
  const perWeek = (list: unknown[]) => list.length / SUGGEST_WEEKS;

  const fixed: FixedSession[] = [];
  const racket = recent.filter((a) => a.sport === "racket");
  for (let day = 0; day < 7; day++) {
    const sessions = racket.filter((a) => weekdayIndex(a.startLocal.slice(0, 10)) === day);
    if (sessions.length >= 3) {
      const minutes = Math.round((median(sessions.map((a) => (sessionSeconds(a) ?? 5400) / 60)) ?? 90) / 5) * 5;
      fixed.push({
        day,
        sport: "racket",
        kind: "match",
        title: "Padel",
        minutes: Math.min(300, Math.max(10, minutes)),
        intensity: "high",
      });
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
    longDay: longRunDay(all, today),
    support,
    strength: Math.max(1, Math.min(3, Math.round(perWeek(recent.filter((a) => a.sport === "strength"))))),
    mobility: Math.min(5, Math.round(perWeek(recent.filter((a) => a.sport === "mindbody")))),
    fixed,
    constraints: "",
    // A model per race (vertical for mountain races), and the return model first while injured.
    model: "auto",
    // Where you usually train, from the last 16 weeks: the track days, the pool days, the mountain day.
    preferences: preferencesFrom(learnHabits(all, today), learnHabits(all, today, TRACK_WEEKS)),
  };
}
