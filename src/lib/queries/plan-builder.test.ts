import { describe, expect, it } from "vitest";
import { createDb } from "../db";
import type { PlanInputs } from "../training/schemas";
import type { PlanSkeleton } from "../training/plan-structure";
import { createBuiltPlan, fillPlanFromTemplate, fillWeekFromTemplate } from "./plan-builder";
import { createGoal, createWorkout, getPlan, listWorkouts, updateWorkout } from "./plans";

const inputs: PlanInputs = {
  availability: [60, 120, 60, 90, 60, 150, 180],
  longDay: 6,
  support: [],
  strength: 1,
  mobility: 0,
  fixed: [{ day: 1, sport: "racket", kind: "match", title: "Padel", minutes: 90, intensity: "high" }],
  constraints: "",
};

describe("plan builder", () => {
  it("creates a plan with a skeleton and fills every week from templates", () => {
    const db = createDb(":memory:");
    const goal = createGoal({ name: "Lake 10K", sport: "running", eventDate: "2027-03-14", distanceM: 10_000, priority: "A" }, db);
    const plan = createBuiltPlan({ name: "10K plan", goalId: goal.id, startDate: "2027-01-04", endDate: "2027-03-14", inputs }, "template", db);
    const result = fillPlanFromTemplate(plan.id, db);

    expect(result).toEqual({ weeks: 10, errors: 0 });
    const saved = getPlan(plan.id, db)!;
    expect((saved.skeleton as PlanSkeleton).weeks.every((w) => w.gen === "template")).toBe(true);
    const workouts = listWorkouts(plan.id, {}, db);
    expect(workouts.filter((w) => w.kind === "race")).toMatchObject([{ date: "2027-03-14", title: "Lake 10K" }]);
    expect(workouts.filter((w) => w.title === "Padel")).toHaveLength(10);
    expect(workouts.filter((w) => w.sport === "running" && w.kind !== "race").every((w) => w.steps?.length)).toBe(true);
  });

  it("regenerates a week around your own and edited workouts without duplicating padel", () => {
    const db = createDb(":memory:");
    const plan = createBuiltPlan({ name: "Base", goalId: null, startDate: "2027-01-04", endDate: "2027-02-28", inputs }, "template", db);
    expect(fillPlanFromTemplate(plan.id, db).errors).toBe(0); // even with no history at all
    const week = { from: "2027-01-11", to: "2027-01-17" };
    const first = listWorkouts(plan.id, week, db);
    const quality = first.find((w) => w.kind === "hills")!;
    updateWorkout(quality.id, { title: "Hills with Luca" }, db);
    createWorkout(plan.id, { date: "2027-01-15", sport: "running", kind: "easy", title: "Club run", durationS: 3000, intensity: "low", fixed: false, status: "planned" }, db);

    fillWeekFromTemplate(plan.id, "2027-01-11", db);
    const again = listWorkouts(plan.id, week, db);
    expect(again.filter((w) => w.title === "Padel")).toHaveLength(1);
    expect(again.map((w) => w.title)).toEqual(expect.arrayContaining(["Hills with Luca", "Club run"]));
    expect(again.filter((w) => w.kind === "hills")).toHaveLength(1); // the edited session is not repeated
  });
});
