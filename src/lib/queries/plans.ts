import { and, asc, desc, eq, gt, gte, inArray, lte, ne, sql } from "drizzle-orm";
import { addDays } from "../dates";
import { getDb, type Db } from "../db";
import {
  type PlannedWorkoutRow,
  plannedWorkouts,
  type TrainingGoalRow,
  type TrainingPlanRow,
  trainingGoals,
  trainingPlans,
} from "../db/schema";
import type { Sport } from "../metrics/sport";
import type { GoalInput, PlanInput, WorkoutInput } from "../training/plan-schemas";
import type { WorkoutRationale } from "../training/rationale";
import type { WorkoutSpec, WorkoutStep } from "../training/workout";

export type Goal = TrainingGoalRow;
export type Plan = TrainingPlanRow;
export type PlannedWorkout = Omit<PlannedWorkoutRow, "spec" | "steps" | "sport" | "excludedActivityIds"> & {
  sport: Sport;
  spec: WorkoutSpec | null;
  steps: WorkoutStep[] | null;
  excludedActivityIds: number[];
};

const toWorkout = (row: PlannedWorkoutRow): PlannedWorkout => ({
  ...row,
  sport: row.sport as Sport,
  spec: (row.spec as WorkoutSpec | null) ?? null,
  steps: (row.steps as WorkoutStep[] | null) ?? null,
  excludedActivityIds: row.excludedActivityIds ?? [],
});

// --- Goals ----------------------------------------------------------------------------------------

export function listGoals(db: Db = getDb()): Goal[] {
  return db.select().from(trainingGoals).orderBy(asc(trainingGoals.eventDate)).all();
}

export function getGoal(id: number, db: Db = getDb()): Goal | null {
  return db.select().from(trainingGoals).where(eq(trainingGoals.id, id)).get() ?? null;
}

export function createGoal(input: GoalInput, db: Db = getDb()): Goal {
  const now = Date.now();
  return db
    .insert(trainingGoals)
    .values({ ...input, createdAt: now, updatedAt: now })
    .returning()
    .get();
}

export function updateGoal(id: number, patch: Partial<GoalInput>, db: Db = getDb()): Goal | null {
  return (
    db
      .update(trainingGoals)
      .set({ ...patch, updatedAt: Date.now() })
      .where(eq(trainingGoals.id, id))
      .returning()
      .get() ?? null
  );
}

export function deleteGoal(id: number, db: Db = getDb()) {
  db.delete(trainingGoals).where(eq(trainingGoals.id, id)).run();
}

// --- Plans ----------------------------------------------------------------------------------------

export function listPlans(db: Db = getDb()): Plan[] {
  return db.select().from(trainingPlans).orderBy(desc(trainingPlans.startDate)).all();
}

export function getPlan(id: number, db: Db = getDb()): Plan | null {
  return db.select().from(trainingPlans).where(eq(trainingPlans.id, id)).get() ?? null;
}

export function getActivePlan(db: Db = getDb()): Plan | null {
  return db.select().from(trainingPlans).where(eq(trainingPlans.status, "active")).get() ?? null;
}

export function createPlan(
  input: PlanInput & { source?: Plan["source"]; inputs?: unknown; skeleton?: unknown },
  db: Db = getDb(),
): Plan {
  const now = Date.now();
  return db
    .insert(trainingPlans)
    .values({ ...input, createdAt: now, updatedAt: now })
    .returning()
    .get();
}

// Every change to a plan or its workouts bumps the revision, so proposals made against an older
// version can be re-checked before they are applied.
export function touchPlan(id: number, db: Db = getDb()) {
  db.update(trainingPlans)
    .set({ revision: sql`${trainingPlans.revision} + 1`, updatedAt: Date.now() })
    .where(eq(trainingPlans.id, id))
    .run();
}

type PlanFields = Partial<
  Pick<
    Plan,
    "name" | "goalId" | "startDate" | "endDate" | "skeleton" | "rationale" | "inputs" | "generation" | "source"
  >
>;

export function updatePlan(id: number, patch: PlanFields, db: Db = getDb()): Plan | null {
  return (
    db
      .update(trainingPlans)
      .set({ ...patch, revision: sql`${trainingPlans.revision} + 1`, updatedAt: Date.now() })
      .where(eq(trainingPlans.id, id))
      .returning()
      .get() ?? null
  );
}

// The previously active plan is archived: only one plan is active at a time.
export function activatePlan(id: number, db: Db = getDb()): Plan | null {
  return db.transaction((tx) => {
    tx.update(trainingPlans)
      .set({ status: "archived", updatedAt: Date.now() })
      .where(eq(trainingPlans.status, "active"))
      .run();
    return (
      tx
        .update(trainingPlans)
        .set({ status: "active", updatedAt: Date.now() })
        .where(eq(trainingPlans.id, id))
        .returning()
        .get() ?? null
    );
  });
}

export function archivePlan(id: number, db: Db = getDb()): Plan | null {
  return (
    db
      .update(trainingPlans)
      .set({ status: "archived", updatedAt: Date.now() })
      .where(eq(trainingPlans.id, id))
      .returning()
      .get() ?? null
  );
}

export function deletePlan(id: number, db: Db = getDb()) {
  db.delete(trainingPlans).where(eq(trainingPlans.id, id)).run();
}

// --- Planned workouts -----------------------------------------------------------------------------

export function listWorkouts(
  planId: number,
  range: { from?: string; to?: string } = {},
  db: Db = getDb(),
): PlannedWorkout[] {
  return db
    .select()
    .from(plannedWorkouts)
    .where(
      and(
        eq(plannedWorkouts.planId, planId),
        range.from ? gte(plannedWorkouts.date, range.from) : undefined,
        range.to ? lte(plannedWorkouts.date, range.to) : undefined,
      ),
    )
    .orderBy(asc(plannedWorkouts.date), asc(plannedWorkouts.slot), asc(plannedWorkouts.id))
    .all()
    .map(toWorkout);
}

export function getWorkout(id: number, db: Db = getDb()): PlannedWorkout | null {
  const row = db.select().from(plannedWorkouts).where(eq(plannedWorkouts.id, id)).get();
  return row ? toWorkout(row) : null;
}

export type NewWorkout = WorkoutInput & { source?: PlannedWorkout["source"]; rationale?: WorkoutRationale | null };

export function createWorkout(planId: number, input: NewWorkout, db: Db = getDb()): PlannedWorkout {
  const now = Date.now();
  const row = db
    .insert(plannedWorkouts)
    .values({ ...input, planId, createdAt: now, updatedAt: now })
    .returning()
    .get();
  touchPlan(planId, db);
  return toWorkout(row);
}

// A generated workout changed by hand is marked edited, so regenerating its week leaves it alone.
// Linking an activity is not an edit of the workout itself. Linking clears that activity from the
// workout's unlinked list.
export function updateWorkout(id: number, patch: Partial<WorkoutInput>, db: Db = getDb()): PlannedWorkout | null {
  const current = getWorkout(id, db);
  if (!current) return null;
  const edits = Object.keys(patch).some((key) => key !== "activityId");
  const excluded = patch.activityId
    ? current.excludedActivityIds.filter((a) => a !== patch.activityId)
    : current.excludedActivityIds;
  // An activity counts for one workout: linking it here takes it from any other of the plan.
  if (patch.activityId) {
    db.update(plannedWorkouts)
      .set({ activityId: null, updatedAt: Date.now() })
      .where(
        and(
          eq(plannedWorkouts.planId, current.planId),
          eq(plannedWorkouts.activityId, patch.activityId),
          ne(plannedWorkouts.id, id),
        ),
      )
      .run();
  }
  const row = db
    .update(plannedWorkouts)
    .set({
      ...patch,
      excludedActivityIds: excluded,
      edited: edits && current.source !== "manual" ? true : current.edited,
      updatedAt: Date.now(),
    })
    .where(eq(plannedWorkouts.id, id))
    .returning()
    .get();
  touchPlan(current.planId, db);
  return toWorkout(row);
}

// "This was not it": the activity stops counting for the workout, now and after any re-match.
export function unlinkActivity(id: number, activityId: number, db: Db = getDb()): PlannedWorkout | null {
  const current = getWorkout(id, db);
  if (!current) return null;
  const row = db
    .update(plannedWorkouts)
    .set({
      excludedActivityIds: [...new Set([...current.excludedActivityIds, activityId])],
      activityId: current.activityId === activityId ? null : current.activityId,
      updatedAt: Date.now(),
    })
    .where(eq(plannedWorkouts.id, id))
    .returning()
    .get();
  touchPlan(current.planId, db);
  return toWorkout(row);
}

// Removes what the template or the AI wrote after a date, keeping what you wrote or edited. Fixed
// commitments the template added (padel) go too: they come back with the weeks that are still planned.
export function deleteGeneratedAfter(planId: number, date: string, db: Db = getDb()) {
  db.delete(plannedWorkouts)
    .where(
      and(
        eq(plannedWorkouts.planId, planId),
        gt(plannedWorkouts.date, date),
        ne(plannedWorkouts.source, "manual"),
        eq(plannedWorkouts.edited, false),
      ),
    )
    .run();
}

export function deleteWorkout(id: number, db: Db = getDb()) {
  const current = getWorkout(id, db);
  if (!current) return;
  db.delete(plannedWorkouts).where(eq(plannedWorkouts.id, id)).run();
  touchPlan(current.planId, db);
}

// Replaces the generated workouts of one week (Monday to Sunday) in a single transaction. Workouts
// you wrote, edited or marked as fixed stay, so a retry never duplicates or overwrites your work.
export function replaceWeek(planId: number, weekStart: string, rows: NewWorkout[], db: Db = getDb()) {
  const weekEnd = addDays(weekStart, 6);
  const now = Date.now();
  db.transaction((tx) => {
    const replaceable = tx
      .select({ id: plannedWorkouts.id })
      .from(plannedWorkouts)
      .where(
        and(
          eq(plannedWorkouts.planId, planId),
          gte(plannedWorkouts.date, weekStart),
          lte(plannedWorkouts.date, weekEnd),
          inArray(plannedWorkouts.source, ["ai", "template"]),
          eq(plannedWorkouts.edited, false),
          eq(plannedWorkouts.fixed, false),
        ),
      )
      .all()
      .map((r) => r.id);
    if (replaceable.length) tx.delete(plannedWorkouts).where(inArray(plannedWorkouts.id, replaceable)).run();
    const fresh = rows.filter((r) => r.date >= weekStart && r.date <= weekEnd);
    if (fresh.length)
      tx.insert(plannedWorkouts)
        .values(fresh.map((r) => ({ ...r, planId, createdAt: now, updatedAt: now })))
        .run();
  });
  touchPlan(planId, db);
}
