import { describe, expect, it } from "vitest";
import { createDb } from "../db";
import { createPlan, createWorkout, getPlan, getWorkout, listWorkouts } from "./plans";
import {
  applyProposal,
  createProposal,
  describeChanges,
  dismissProposal,
  getProposal,
  unknownWorkouts,
} from "./proposals";

function setup() {
  const db = createDb(":memory:");
  const plan = createPlan({ name: "Base", startDate: "2026-10-26", endDate: "2026-12-20" }, db);
  const base = { sport: "running" as const, intensity: "low" as const, fixed: false, status: "planned" as const };
  const past = createWorkout(
    plan.id,
    { ...base, date: "2026-10-27", kind: "easy", title: "Easy run", durationS: 2700 },
    db,
  );
  const intervals = createWorkout(
    plan.id,
    {
      ...base,
      date: "2026-10-29",
      kind: "intervals",
      title: "Intervals",
      durationS: 3000,
      intensity: "high",
      spec: { sport: "running", kind: "intervals", min: 50, work: { reps: 5, min: 3, zone: "I", recMin: 2 } },
    },
    db,
  );
  const long = createWorkout(
    plan.id,
    { ...base, date: "2026-11-01", kind: "long", title: "Long run", durationS: 5400, source: "ai" },
    db,
  );
  const padel = createWorkout(
    plan.id,
    {
      ...base,
      date: "2026-10-31",
      sport: "racket",
      kind: "match",
      title: "Padel",
      durationS: 5400,
      fixed: true,
      intensity: "high",
    },
    db,
  );
  return { db, plan, past, intervals, long, padel };
}

describe("proposals", () => {
  it("describes changes before and after", () => {
    const { db, intervals, long } = setup();
    expect(
      describeChanges(
        [
          { op: "move", workoutId: intervals.id, toDate: "2026-10-30" },
          { op: "update", workoutId: long.id, min: 75 },
        ],
        db,
      ),
    ).toEqual(["Move Thu 29 Oct: Intervals (50 min) → Fri 30 Oct", "Change Sun 1 Nov: Long run (90 min) → 75 min"]);
  });

  it("applies valid changes, skips the ones that no longer make sense, and marks edited workouts", () => {
    const { db, plan, past, intervals, long, padel } = setup();
    const p = createProposal(
      {
        planId: plan.id,
        origin: "chat",
        summary: "Lighter week after poor sleep",
        changes: [
          { op: "update", workoutId: intervals.id, work: { reps: 3, min: 3, zone: "I", recMin: 2 }, min: 40 },
          { op: "update", workoutId: long.id, min: 75 },
          { op: "skip", workoutId: past.id },
          { op: "move", workoutId: padel.id, toDate: "2026-11-02" },
          { op: "add", date: "2026-10-30", sport: "mindbody", kind: "mobility", min: 20, title: "Mobility" },
        ],
      },
      db,
    );
    const result = applyProposal(p.id, db, "2026-10-28")!;

    expect(result.applied).toBe(3);
    expect(result.skipped.map((s) => s.reason)).toEqual([
      "the workout is in the past",
      "fixed commitments are not changed",
    ]);
    expect(getWorkout(intervals.id, db)).toMatchObject({ durationS: 2400, spec: { work: { reps: 3 } } });
    expect(getWorkout(intervals.id, db)?.steps?.length).toBe(3);
    expect(getWorkout(long.id, db)).toMatchObject({ durationS: 4500, edited: true });
    expect(listWorkouts(plan.id, {}, db).some((w) => w.title === "Mobility")).toBe(true);
    expect(getProposal(p.id, db)?.status).toBe("applied");
    expect(applyProposal(p.id, db, "2026-10-28")).toBeNull(); // only once
    expect(getPlan(plan.id, db)!.revision).toBeGreaterThan(p.baseRevision);
  });

  it("can be dismissed, and knows which workouts are not in the plan", () => {
    const { db, plan, long } = setup();
    const p = createProposal(
      { planId: plan.id, origin: "review", summary: "x", changes: [{ op: "skip", workoutId: long.id }] },
      db,
    );
    expect(dismissProposal(p.id, db)).toBe(true);
    expect(getProposal(p.id, db)?.status).toBe("dismissed");
    expect(
      unknownWorkouts(
        plan.id,
        [
          { op: "skip", workoutId: 999 },
          { op: "swap", a: long.id, b: 998 },
        ],
        db,
      ),
    ).toEqual([999, 998]);
  });
});

describe("the reviewer's own changes", () => {
  it("keeps the reason for a changed or added session as its rationale", () => {
    const db = createDb(":memory:");
    const plan = createPlan({ name: "Base", startDate: "2026-10-26", endDate: "2026-12-20" }, db);
    const run = createWorkout(
      plan.id,
      {
        date: "2026-11-03",
        sport: "running",
        kind: "easy",
        title: "Easy run",
        durationS: 2700,
        intensity: "low",
        fixed: false,
        status: "planned",
      },
      db,
    );
    const p = createProposal(
      {
        planId: plan.id,
        origin: "review",
        summary: "Less after a hard week",
        changes: [
          { op: "update", workoutId: run.id, min: 30, why: "HRV is low: keep it short" },
          {
            op: "add",
            date: "2026-11-05",
            sport: "mindbody",
            kind: "mobility",
            min: 20,
            title: "Mobility",
            why: "Easy day for the knee",
          },
        ],
      },
      db,
    );
    expect(applyProposal(p.id, db, "2026-11-02")!.applied).toBe(2);
    expect(getWorkout(run.id, db)!.rationale).toMatchObject({ text: "HRV is low: keep it short", by: "review" });
    expect(listWorkouts(plan.id, {}, db).find((w) => w.title === "Mobility")!.rationale).toMatchObject({
      text: "Easy day for the knee",
    });
  });

  it("describes a change of model and refuses one dated in the past", () => {
    const db = createDb(":memory:");
    const plan = createPlan({ name: "Base", startDate: "2026-10-26", endDate: "2026-12-20" }, db);
    expect(
      describeChanges([{ op: "setParams", fromDate: "2026-11-09", model: "return", params: { growth: 1.05 } }], db),
    ).toEqual(["From Mon 9 Nov: Return to running model, growth 1.05"]);
    const p = createProposal(
      {
        planId: plan.id,
        origin: "review",
        summary: "x",
        changes: [{ op: "setParams", fromDate: "2026-10-26", model: "return" }],
      },
      db,
    );
    expect(applyProposal(p.id, db, "2026-11-02")!.skipped).toHaveLength(1);
  });

  it("does not change the model of a plan written by hand", () => {
    const db = createDb(":memory:");
    const plan = createPlan({ name: "Mine", startDate: "2026-10-26", endDate: "2026-12-20" }, db);
    const p = createProposal(
      {
        planId: plan.id,
        origin: "chat",
        summary: "x",
        changes: [{ op: "setParams", fromDate: "2026-11-09", model: "return" }],
      },
      db,
    );
    expect(applyProposal(p.id, db, "2026-11-02")!.skipped[0].reason).toMatch(/by hand/);
  });
});
