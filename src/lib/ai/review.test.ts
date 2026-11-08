import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { createDb } from "../db";
import { healthDays } from "../db/schema";
import { createBuiltPlan } from "../queries/plan-builder";
import { createGoal, createPlan, createWorkout } from "../queries/plans";
import { listProposals } from "../queries/proposals";
import { createInjury, addPain } from "../queries/injuries";
import { reviewInput, reviewState, runReview } from "./review";

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 5, text: 5, reasoning: undefined },
};
const answering = (text: string) =>
  new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: "text", text }],
      finishReason: { unified: "stop", raw: undefined },
      usage,
      warnings: [],
    }),
  });

describe("weekly review", () => {
  it("saves the summary and turns valid changes to next week into proposals", async () => {
    const db = createDb(":memory:");
    const plan = createPlan({ name: "Base", startDate: "2026-10-19", endDate: "2026-12-20" }, db);
    const base = { sport: "running" as const, fixed: false, status: "planned" as const };
    createWorkout(
      plan.id,
      { ...base, date: "2026-10-22", kind: "intervals", title: "Intervals", durationS: 3000, intensity: "high" },
      db,
    );
    const next = createWorkout(
      plan.id,
      { ...base, date: "2026-10-29", kind: "threshold", title: "Threshold", durationS: 3000, intensity: "high" },
      db,
    );
    db.insert(healthDays)
      .values(
        ["2026-10-20", "2026-10-21", "2026-10-22"].map((date) => ({
          kind: "hrv" as const,
          date,
          raw: { lastNightAvg: 40, status: "LOW" },
          syncedAt: 0,
        })),
      )
      .run();

    const answer = JSON.stringify({
      summary: "**Summary** You missed the intervals and HRV is low.",
      proposals: [
        { summary: "Make Thursday easy", changes: [{ op: "update", workoutId: next.id, min: "40", intensity: "low" }] },
        { summary: "Bad: a workout that is not in next week", changes: [{ op: "skip", workoutId: 9999 }] },
        { summary: "Bad shape", changes: [{ op: "teleport" }] },
      ],
    });
    await runReview(
      plan.id,
      "2026-10-19",
      {
        prepared: { model: answering(answer), name: "mock:1b", capabilities: [] },
        signal: new AbortController().signal,
        today: "2026-10-26",
      },
      db,
    );

    const state = reviewState(plan.id, "2026-10-21", db, "2026-10-26");
    expect(state.insight?.content).toMatch(/missed the intervals/);
    expect(state.stale).toBe(false);
    expect(state.proposals.map((p) => p.summary)).toEqual(["Make Thursday easy"]);
    expect(state.proposals[0].lines[0]).toMatch(/Threshold.*40 min, low intensity/);
    expect(listProposals(plan.id, null, db)).toHaveLength(1);
  });
});

describe("weekly review v3", () => {
  const seed = () => {
    const db = createDb(":memory:");
    const plan = createPlan({ name: "Base", startDate: "2026-10-19", endDate: "2026-12-20" }, db);
    const base = { sport: "running" as const, fixed: false, status: "planned" as const, intensity: "low" as const };
    createWorkout(plan.id, { ...base, date: "2026-10-22", kind: "easy", title: "Easy run", durationS: 2400 }, db);
    const next = createWorkout(
      plan.id,
      { ...base, date: "2026-10-29", kind: "long", title: "Long run", durationS: 4800 },
      db,
    );
    return { db, plan, next };
  };

  it("tells the coach about the injury, its pain and next week's sessions with their sport", () => {
    const { db, plan } = seed();
    const knee = createInjury(
      { area: "knee", side: "left", kind: "iliotibial band syndrome", startDate: "2026-08-30", status: "returning" },
      db,
    );
    addPain(knee.id, { date: "2026-10-23", during: 3, nextMorning: 2 }, db);
    const { context } = reviewInput(plan.id, "2026-10-19", "2026-10-26", db);
    expect(context.injury).toMatchObject({
      what: "left knee: iliotibial band syndrome",
      status: "returning",
      lastPain: { during: 3 },
    });
    expect(context.nextWeek[0]).toMatchObject({ sport: "running", kind: "long", min: 80 });
    expect(context.recovery).toHaveProperty("bodyBatteryMaxAvg7");
  });

  it("keeps a review of a past week from going stale as the days pass", () => {
    const { db, plan } = seed();
    expect(reviewInput(plan.id, "2026-10-19", "2026-10-26", db).inputHash).toBe(
      reviewInput(plan.id, "2026-10-19", "2026-10-29", db).inputHash,
    );
  });

  it("tries once more after an answer it cannot read, and drops additions outside next week", async () => {
    const { db, plan, next } = seed();
    let calls = 0;
    const answers = [
      "not json at all",
      JSON.stringify({
        summary: "Knee first.",
        proposals: [
          {
            summary: "Shorter long run",
            changes: [{ op: "update", workoutId: next.id, min: 50, why: "Pain 3/10 after Thursday" }],
          },
          { summary: "Easier model", changes: [{ op: "setParams", fromDate: "2026-10-26", model: "return" }] },
          {
            summary: "Too late",
            changes: [{ op: "add", date: "2026-11-09", sport: "running", kind: "easy", min: 30, title: "Easy run" }],
          },
        ],
      }),
    ];
    const model = new MockLanguageModelV4({
      doGenerate: async () => ({
        content: [{ type: "text", text: answers[Math.min(calls++, 1)] }],
        finishReason: { unified: "stop", raw: undefined },
        usage,
        warnings: [],
      }),
    });
    await runReview(
      plan.id,
      "2026-10-19",
      {
        prepared: { model, name: "mock:1b", capabilities: [] },
        signal: new AbortController().signal,
        today: "2026-10-26",
      },
      db,
    );
    expect(calls).toBe(2);
    expect(
      listProposals(plan.id, null, db)
        .map((p) => p.summary)
        .sort(),
    ).toEqual(["Easier model", "Shorter long run"]);
  });

  it("names the race ahead of a plan toward one race", () => {
    const db = createDb(":memory:");
    const goal = createGoal(
      { name: "Lake 10K", sport: "running", eventDate: "2026-11-22", distanceM: 10_000, priority: "A" },
      db,
    );
    const plan = createBuiltPlan(
      {
        name: "10K",
        goalId: goal.id,
        startDate: "2026-10-19",
        endDate: "2026-11-22",
        inputs: {
          availability: [60, 90, 60, 90, 60, 120, 150],
          longDay: 6,
          support: [],
          strength: 0,
          mobility: 0,
          fixed: [],
          constraints: "",
        },
      },
      "template",
      db,
    );
    const { context } = reviewInput(plan.id, "2026-10-19", "2026-10-26", db);
    expect(context.nextWeekPlan?.raceAhead).toBe("Lake 10K on 2026-11-22");
  });
});
