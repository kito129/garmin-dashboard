import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createDb } from "../db";
import { toActivityRow, upsertActivities } from "../sync/activities";
import { trainingPlans } from "../db/schema";
import {
  activatePlan,
  createGoal,
  createPlan,
  createWorkout,
  deleteGoal,
  deletePlan,
  getActivePlan,
  getWorkout,
  getPlan,
  listWorkouts,
  replaceWeek,
  unlinkActivity,
  updateWorkout,
} from "./plans";
import { workoutPatch } from "../training/plan-schemas";

const plan = { name: "Autumn base", startDate: "2026-10-26", endDate: "2026-12-20" };
const easy = (date: string, extra = {}) => ({
  date,
  sport: "running" as const,
  kind: "easy",
  title: "Easy run",
  durationS: 2700,
  intensity: "low" as const,
  fixed: false,
  status: "planned" as const,
  ...extra,
});

describe("plans", () => {
  it("keeps a single active plan, archiving the previous one", () => {
    const db = createDb(":memory:");
    const a = createPlan(plan, db);
    const b = createPlan({ ...plan, name: "Winter" }, db);
    activatePlan(a.id, db);
    activatePlan(b.id, db);
    expect(getActivePlan(db)?.id).toBe(b.id);
    expect(getPlan(a.id, db)?.status).toBe("archived");
    expect(() => db.update(trainingPlans).set({ status: "active" }).where(eq(trainingPlans.id, a.id)).run()).toThrow(
      /UNIQUE/,
    );
  });

  it("drops a deleted goal from its plans and deletes workouts with their plan", () => {
    const db = createDb(":memory:");
    const goal = createGoal({ name: "Sgamelaa", sport: "running", eventDate: "2027-08-29", priority: "A" }, db);
    const p = createPlan({ ...plan, goalId: goal.id }, db);
    createWorkout(p.id, easy("2026-10-27"), db);
    deleteGoal(goal.id, db);
    expect(getPlan(p.id, db)?.goalId).toBeNull();
    deletePlan(p.id, db);
    expect(listWorkouts(p.id, {}, db)).toEqual([]);
  });

  it("bumps the revision on every change and marks hand-edited generated workouts", () => {
    const db = createDb(":memory:");
    const p = createPlan(plan, db);
    const w = createWorkout(p.id, { ...easy("2026-10-27"), source: "ai" }, db);
    expect(getPlan(p.id, db)?.revision).toBe(1);
    const edited = updateWorkout(w.id, { durationS: 3000 }, db);
    expect(edited).toMatchObject({ durationS: 3000, edited: true });
    expect(getPlan(p.id, db)?.revision).toBe(2);
  });

  it("replaces only the generated, untouched workouts of a week", () => {
    const db = createDb(":memory:");
    const p = createPlan(plan, db);
    createWorkout(p.id, { ...easy("2026-10-27"), source: "ai", title: "old AI run" }, db);
    createWorkout(p.id, { ...easy("2026-10-28"), title: "my own run" }, db);
    createWorkout(
      p.id,
      { ...easy("2026-10-31"), source: "template", sport: "racket", kind: "match", title: "Padel", fixed: true },
      db,
    );
    const edited = createWorkout(p.id, { ...easy("2026-10-29"), source: "ai", title: "edited AI run" }, db);
    updateWorkout(edited.id, { title: "edited AI run, longer" }, db);
    createWorkout(p.id, { ...easy("2026-11-03"), source: "ai", title: "next week" }, db);

    const week = [
      easy("2026-10-27", { title: "new AI run", source: "ai" }),
      easy("2026-11-05", { title: "outside the week", source: "ai" }),
    ];
    replaceWeek(p.id, "2026-10-26", week, db);
    replaceWeek(p.id, "2026-10-26", week, db); // a retry must not duplicate

    expect(listWorkouts(p.id, {}, db).map((w) => w.title)).toEqual([
      "new AI run",
      "my own run",
      "edited AI run, longer",
      "Padel",
      "next week",
    ]);
  });

  it("remembers an unlinked activity without marking a generated workout as edited", () => {
    const db = createDb(":memory:");
    const p = createPlan(plan, db);
    const w = createWorkout(p.id, { ...easy("2026-10-27"), source: "template" }, db);
    expect(w.excludedActivityIds).toEqual([]);
    unlinkActivity(w.id, 42, db);
    const after = unlinkActivity(w.id, 42, db)!;
    expect(after.excludedActivityIds).toEqual([42]);
    expect(after.edited).toBe(false);
  });

  it("reads a patch without filling in defaults it did not send", () => {
    expect(workoutPatch.parse({ activityId: 5 })).toEqual({ activityId: 5 });
    expect(workoutPatch.parse({ excludeActivityId: 7 })).toEqual({ excludeActivityId: 7 });
  });

  it("gives an activity to one workout: linking it again takes it from the first", () => {
    const db = createDb(":memory:");
    upsertActivities(db, [
      toActivityRow(
        {
          activityId: 7,
          activityName: "Run",
          activityType: { typeKey: "running" },
          startTimeLocal: "2026-10-27 18:00:00",
          startTimeGMT: "2026-10-27 16:00:00",
          beginTimestamp: Date.parse("2026-10-27T16:00:00Z"),
          duration: 2700,
        },
        0,
      )!,
    ]);
    const p = createPlan(plan, db);
    const a = createWorkout(p.id, easy("2026-10-27"), db);
    const b = createWorkout(p.id, easy("2026-10-28"), db);
    updateWorkout(a.id, { activityId: 7 }, db);
    updateWorkout(b.id, { activityId: 7 }, db);
    expect(getWorkout(a.id, db)?.activityId).toBeNull();
    expect(getWorkout(b.id, db)?.activityId).toBe(7);
  });
});
