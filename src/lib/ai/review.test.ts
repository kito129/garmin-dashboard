import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { createDb } from "../db";
import { healthDays } from "../db/schema";
import { createPlan, createWorkout } from "../queries/plans";
import { listProposals } from "../queries/proposals";
import { reviewState, runReview } from "./review";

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
