import { describe, expect, it } from "vitest";
import { createDb } from "../db";
import type { PlanInputs } from "../training/plan-schemas";
import type { PlanSkeleton } from "../training/skeleton";
import {
  convertToSeason,
  createBuiltPlan,
  retunePlan,
  fillPlanFromTemplate,
  fillWeekFromTemplate,
} from "./plan-builder";
import { createGoal, createWorkout, getPlan, listWorkouts, updatePlan, updateWorkout } from "./plans";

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
    const goal = createGoal(
      { name: "Lake 10K", sport: "running", eventDate: "2027-03-14", distanceM: 10_000, priority: "A" },
      db,
    );
    const plan = createBuiltPlan(
      { name: "10K plan", goalId: goal.id, startDate: "2027-01-04", endDate: "2027-03-14", inputs },
      "template",
      db,
    );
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
    const plan = createBuiltPlan(
      { name: "Base", goalId: null, startDate: "2027-01-04", endDate: "2027-02-28", inputs },
      "template",
      db,
    );
    expect(fillPlanFromTemplate(plan.id, db).errors).toBe(0); // even with no history at all
    const week = { from: "2027-01-11", to: "2027-01-17" };
    const first = listWorkouts(plan.id, week, db);
    const quality = first.find((w) => w.kind === "hills")!;
    updateWorkout(quality.id, { title: "Hills with Luca" }, db);
    createWorkout(
      plan.id,
      {
        date: "2027-01-15",
        sport: "running",
        kind: "easy",
        title: "Club run",
        durationS: 3000,
        intensity: "low",
        fixed: false,
        status: "planned",
      },
      db,
    );

    fillWeekFromTemplate(plan.id, "2027-01-11", db);
    const again = listWorkouts(plan.id, week, db);
    expect(again.filter((w) => w.title === "Padel")).toHaveLength(1);
    expect(again.map((w) => w.title)).toEqual(expect.arrayContaining(["Hills with Luca", "Club run"]));
    expect(again.filter((w) => w.kind === "hills")).toHaveLength(1); // the edited session is not repeated
  });

  it("builds a season over several goals and keeps every week within the rules", () => {
    const db = createDb(":memory:");
    const half = createGoal(
      { name: "Half", sport: "running", eventDate: "2027-03-14", distanceM: 21_100, priority: "A" },
      db,
    );
    const trail = createGoal(
      {
        name: "Mountain race",
        sport: "running",
        eventDate: "2027-07-18",
        distanceM: 20_000,
        elevGainM: 1800,
        priority: "A",
      },
      db,
    );
    const plan = createBuiltPlan(
      {
        name: "Season",
        goalId: half.id,
        startDate: "2027-01-04",
        endDate: "2027-03-14",
        inputs: { ...inputs, goalIds: [trail.id, half.id] },
      },
      "template",
      db,
    );
    const skeleton = getPlan(plan.id, db)!.skeleton as PlanSkeleton;

    // The plan runs through the two recovery weeks after the last race, and every week knows its race.
    expect(getPlan(plan.id, db)!.endDate).toBe("2027-08-01");
    expect(skeleton.weeks.at(-1)!.weekStart).toBe("2027-07-26");
    expect([...new Set(skeleton.weeks.map((w) => w.goal?.name))]).toEqual(["Half", "Mountain race"]);

    const result = fillPlanFromTemplate(plan.id, db);
    const broken = (getPlan(plan.id, db)!.skeleton as PlanSkeleton).weeks
      .filter((w) => w.violations?.length)
      .map((w) => `${w.weekStart} ${w.phase}${w.recovery ? " recovery" : ""}: ${w.violations!.join(" | ")}`);
    expect(broken).toEqual([]);
    expect(result.errors).toBe(0);
    const workouts = listWorkouts(plan.id, {}, db);
    expect(workouts.filter((w) => w.kind === "race").map((w) => [w.date, w.title])).toEqual([
      ["2027-03-14", "Half"],
      ["2027-07-18", "Mountain race"],
    ]);
    // Recovery after the half: nothing hard and no long run longer than an easy hour.
    const recovery = workouts.filter((w) => w.date >= "2027-03-15" && w.date <= "2027-03-28" && w.sport === "running");
    expect(recovery.length).toBeGreaterThan(0);
    expect(recovery.every((w) => w.intensity === "low")).toBe(true);
  });

  it("turns a plan toward one race into a season, keeping the weeks that have passed", () => {
    const db = createDb(":memory:");
    const half = createGoal(
      { name: "Half", sport: "running", eventDate: "2027-03-14", distanceM: 21_100, priority: "A" },
      db,
    );
    const trail = createGoal(
      {
        name: "Mountain race",
        sport: "running",
        eventDate: "2027-07-18",
        distanceM: 20_000,
        elevGainM: 1800,
        priority: "A",
      },
      db,
    );
    const plan = createBuiltPlan(
      { name: "Toward the half", goalId: half.id, startDate: "2027-01-04", endDate: "2027-03-14", inputs },
      "template",
      db,
    );
    fillPlanFromTemplate(plan.id, db);
    const before = listWorkouts(plan.id, { to: "2027-01-24" }, db).map((w) => w.id);

    const season = convertToSeason(plan.id, [half.id, trail.id], db, "2027-01-20");
    const skeleton = season.skeleton as PlanSkeleton;
    expect(season.endDate).toBe("2027-08-01");
    expect(season.goalId).toBe(half.id);
    // Weeks up to the current one are the old ones; the rest belong to the season.
    expect(skeleton.weeks.filter((w) => w.weekStart <= "2027-01-18").every((w) => w.goal?.name === "Half")).toBe(true);
    expect(skeleton.weeks.map((w) => w.index)).toEqual(skeleton.weeks.map((_, i) => i + 1));
    expect(listWorkouts(plan.id, { to: "2027-01-24" }, db).map((w) => w.id)).toEqual(before);
    expect(listWorkouts(plan.id, {}, db).some((w) => w.kind === "race" && w.title === "Mountain race")).toBe(true);
  });

  it("makes the nearest race the plan's goal, whatever the order the goals came in, and clears what lies beyond the new end", () => {
    const db = createDb(":memory:");
    const late = createGoal(
      {
        name: "Mountain race",
        sport: "running",
        eventDate: "2027-07-18",
        distanceM: 20_000,
        elevGainM: 1800,
        priority: "A",
      },
      db,
    );
    const early = createGoal(
      { name: "Half", sport: "running", eventDate: "2027-03-14", distanceM: 21_100, priority: "A" },
      db,
    );
    const long = createGoal(
      {
        name: "Autumn ultra",
        sport: "running",
        eventDate: "2027-10-10",
        distanceM: 50_000,
        elevGainM: 2500,
        priority: "A",
      },
      db,
    );
    const plan = createBuiltPlan(
      { name: "Toward the ultra", goalId: long.id, startDate: "2027-01-04", endDate: "2027-10-10", inputs },
      "template",
      db,
    );
    fillPlanFromTemplate(plan.id, db);
    expect(listWorkouts(plan.id, { from: "2027-08-01" }, db).length).toBeGreaterThan(0);

    const season = convertToSeason(
      plan.id,
      [late.id, long.id, early.id]
        .slice(0, 2)
        .concat(early.id)
        .filter((id) => id !== long.id),
      db,
      "2027-01-20",
    );
    expect(season.goalId).toBe(early.id);
    // The plan now ends after the mountain race; the ultra's autumn weeks are gone.
    expect(season.endDate).toBe("2027-08-01");
    expect(listWorkouts(plan.id, { from: "2027-08-02" }, db)).toEqual([]);
  });

  it("carries on from the last full week of the plan instead of restarting the ramp", () => {
    const db = createDb(":memory:");
    const half = createGoal(
      { name: "Half", sport: "running", eventDate: "2027-03-14", distanceM: 21_100, priority: "A" },
      db,
    );
    const trail = createGoal(
      {
        name: "Mountain race",
        sport: "running",
        eventDate: "2027-07-18",
        distanceM: 20_000,
        elevGainM: 1800,
        priority: "A",
      },
      db,
    );
    const plan = createBuiltPlan(
      { name: "Toward the half", goalId: half.id, startDate: "2027-01-04", endDate: "2027-03-14", inputs },
      "template",
      db,
    );
    const old = (getPlan(plan.id, db)!.skeleton as PlanSkeleton).weeks;
    const lastFull = old.filter((w) => w.weekStart < "2027-02-01" && !w.cutback && w.phase !== "taper").at(-1)!;
    const season = convertToSeason(plan.id, [half.id, trail.id], db, "2027-01-27").skeleton as PlanSkeleton;
    const first = season.weeks.find((w) => w.weekStart === "2027-02-01")!;
    expect(first.targets.goalMin).toBeGreaterThanOrEqual(lastFull.targets.goalMin);
  });

  it("saves why each generated session is there, with the numbers it was decided from", () => {
    const db = createDb(":memory:");
    const goal = createGoal(
      { name: "Lake 10K", sport: "running", eventDate: "2027-03-14", distanceM: 10_000, priority: "A" },
      db,
    );
    const plan = createBuiltPlan(
      { name: "10K plan", goalId: goal.id, startDate: "2027-01-04", endDate: "2027-03-14", inputs },
      "template",
      db,
    );
    fillPlanFromTemplate(plan.id, db);
    const long = listWorkouts(plan.id, {}, db).find((w) => w.kind === "long")!;
    expect(long.rationale).toMatchObject({
      by: "template",
      metrics: { race: "Lake 10K", "weeks to race": expect.any(Number), phase: expect.any(String) },
    });
    expect(long.rationale!.purpose).toMatch(/Lake 10K/);
    const padel = listWorkouts(plan.id, {}, db).find((w) => w.title === "Padel")!;
    expect(padel.rationale!.purpose).toMatch(/fixed commitment/);
  });

  it("retunes a plan from a week on: the earlier weeks stay, the later ones follow the new model", () => {
    const db = createDb(":memory:");
    const goal = createGoal(
      { name: "Half", sport: "running", eventDate: "2027-04-11", distanceM: 21_100, priority: "A" },
      db,
    );
    const plan = createBuiltPlan(
      { name: "Half", goalId: goal.id, startDate: "2027-01-04", endDate: "2027-04-11", inputs },
      "template",
      db,
    );
    fillPlanFromTemplate(plan.id, db);
    const before = (getPlan(plan.id, db)!.skeleton as PlanSkeleton).weeks;
    const earlyIds = listWorkouts(plan.id, { to: "2027-01-31" }, db).map((w) => w.id);

    const tuned = retunePlan(plan.id, "2027-02-01", { model: "return" }, db, "2027-01-28");
    const weeks = (tuned.skeleton as PlanSkeleton).weeks;
    expect(weeks.map((w) => w.phase)).toEqual(before.map((w) => w.phase)); // the phases stay
    expect(weeks.filter((w) => w.weekStart < "2027-02-01").every((w) => !w.model)).toBe(true);
    expect(weeks.filter((w) => w.weekStart >= "2027-02-01").every((w) => w.model === "return")).toBe(true);
    expect((tuned.inputs as PlanInputs).model).toBe("return");
    expect(listWorkouts(plan.id, { to: "2027-01-31" }, db).map((w) => w.id)).toEqual(earlyIds);
    // Return to running has no quality before the peak.
    const later = listWorkouts(plan.id, { from: "2027-02-01", to: "2027-02-28" }, db);
    expect(later.some((w) => w.spec?.work)).toBe(false);
  });

  it("never retunes the week under way: it starts next Monday at the earliest", () => {
    const db = createDb(":memory:");
    const goal = createGoal(
      { name: "Half", sport: "running", eventDate: "2027-04-11", distanceM: 21_100, priority: "A" },
      db,
    );
    const plan = createBuiltPlan(
      { name: "Half", goalId: goal.id, startDate: "2027-01-04", endDate: "2027-04-11", inputs },
      "template",
      db,
    );
    fillPlanFromTemplate(plan.id, db);
    const thisWeek = listWorkouts(plan.id, { from: "2027-02-01", to: "2027-02-07" }, db).map((w) => w.id);
    retunePlan(plan.id, "2027-02-03", { model: "return" }, db, "2027-02-03");
    expect(listWorkouts(plan.id, { from: "2027-02-01", to: "2027-02-07" }, db).map((w) => w.id)).toEqual(thisWeek);
  });

  it("fills a season week saved without the race's sport with the plan's sport", () => {
    const db = createDb(":memory:");
    const half = createGoal(
      { name: "Half", sport: "running", eventDate: "2027-03-14", distanceM: 21_100, priority: "A" },
      db,
    );
    const plan = createBuiltPlan(
      {
        name: "Season",
        goalId: half.id,
        startDate: "2027-01-04",
        endDate: "2027-03-14",
        inputs: { ...inputs, goalIds: [half.id] },
      },
      "template",
      db,
    );
    const skeleton = getPlan(plan.id, db)!.skeleton as PlanSkeleton;
    // As stored by the first version of seasons.
    const old = {
      ...skeleton,
      weeks: skeleton.weeks.map((w) => ({
        ...w,
        goal: w.goal && {
          goalId: w.goal.goalId,
          name: w.goal.name,
          eventDate: w.goal.eventDate,
          kind: w.goal.kind,
          trail: w.goal.trail,
        },
      })),
    };
    updatePlan(plan.id, { skeleton: old as PlanSkeleton }, db);
    fillWeekFromTemplate(plan.id, "2027-01-18", db);
    expect(listWorkouts(plan.id, { from: "2027-01-18", to: "2027-01-24" }, db).some((w) => w.sport === "running")).toBe(
      true,
    );
  });
});
