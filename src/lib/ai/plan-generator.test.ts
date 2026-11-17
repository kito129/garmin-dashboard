import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { createDb, type Db } from "../db";
import { createBuiltPlan, weekContext } from "../queries/plan-builder";
import { getPlan, listWorkouts } from "../queries/plans";
import { WEEKDAYS, type PlanInputs } from "../contract/plans";
import type { PlanSkeleton } from "../training/skeleton";
import { templateWeek } from "../training/templates";
import type { GenerationState } from "../contract/ai";
import { generatePlan } from "./plan-generator";
import type { PreparedModel } from "./provider";

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 5, text: 5, reasoning: undefined },
};

function answering(texts: (string | Error)[]): { prepared: PreparedModel; calls: () => number } {
  let n = 0;
  const model = new MockLanguageModelV4({
    doGenerate: async () => {
      const next = texts[Math.min(n++, texts.length - 1)];
      if (next instanceof Error) throw next;
      return {
        content: [{ type: "text", text: next }],
        finishReason: { unified: "stop", raw: undefined },
        usage,
        warnings: [],
      };
    },
  });
  return { prepared: { model, name: "mock:1b", capabilities: ["completion"] }, calls: () => n };
}

const inputs: PlanInputs = {
  availability: [60, 120, 60, 90, 60, 150, 180],
  longDay: 6,
  support: [],
  strength: 1,
  mobility: 0,
  fixed: [{ day: 1, sport: "racket", kind: "match", title: "Padel", minutes: 90, intensity: "high" }],
  constraints: "",
};

function setup(): { db: Db; planId: number; firstWeek: string } {
  const db = createDb(":memory:");
  const plan = createBuiltPlan(
    { name: "Base", goalId: null, startDate: "2027-01-04", endDate: "2027-02-28", inputs },
    "ai",
    db,
  );
  return { db, planId: plan.id, firstWeek: (plan.skeleton as PlanSkeleton).weeks[0].weekStart };
}

// The template's own week, written the way the model answers.
function draftAsAnswer(db: Db, planId: number, weekStart: string, rename = (t: string) => t) {
  const c = weekContext(getPlan(planId, db)!, weekStart, db);
  const sessions = templateWeek(c.week, c.template)
    .filter((d) => !d.fixed)
    .map((d) => ({
      day: WEEKDAYS[(new Date(`${d.date}T12:00:00Z`).getUTCDay() + 6) % 7].toUpperCase(),
      sport: d.sport,
      kind: d.kind,
      min: String(Math.round((d.durationS ?? 0) / 60)),
      title: rename(d.title),
      ...(d.spec?.work ? { work: d.spec.work } : {}),
    }));
  return JSON.stringify({ sessions, note: "Easing in." });
}

const generation = (db: Db, planId: number) => getPlan(planId, db)!.generation as GenerationState;
const weekGen = (db: Db, planId: number, i = 0) => (getPlan(planId, db)!.skeleton as PlanSkeleton).weeks[i];

describe("generatePlan", () => {
  it("saves a week the model wrote within the rules, read leniently", async () => {
    const { db, planId, firstWeek } = setup();
    const { prepared } = answering([draftAsAnswer(db, planId, firstWeek, (t) => `${t} (coach)`)]);
    await generatePlan(planId, { prepared, signal: new AbortController().signal, weeks: [firstWeek] }, db);

    expect(weekGen(db, planId)).toMatchObject({ gen: "ai" });
    expect(generation(db, planId)).toMatchObject({ status: "done", done: 1, total: 1, fallbacks: 0 });
    const titles = listWorkouts(planId, {}, db).map((w) => w.title);
    expect(titles).toContain("Padel");
    expect(titles.some((t) => t.endsWith("(coach)"))).toBe(true);
    expect(listWorkouts(planId, {}, db).every((w) => w.source === "ai" || w.fixed)).toBe(true);
  });

  it("retries with the broken rules, then keeps the template draft", async () => {
    const { db, planId, firstWeek } = setup();
    const tooMuch = JSON.stringify({
      sessions: WEEKDAYS.map((day) => ({
        day,
        sport: "running",
        kind: "intervals",
        min: 60,
        title: "Hard",
        work: { reps: 6, min: 4, zone: "I" },
      })),
    });
    const { prepared, calls } = answering([tooMuch, "not json at all", tooMuch]);
    await generatePlan(planId, { prepared, signal: new AbortController().signal, weeks: [firstWeek] }, db);

    expect(calls()).toBe(3);
    expect(weekGen(db, planId)).toMatchObject({ gen: "template" });
    expect(generation(db, planId)).toMatchObject({ status: "done", fallbacks: 1 });
    expect(listWorkouts(planId, {}, db).filter((w) => w.source === "template").length).toBeGreaterThan(0);
  });

  it("stops with a hint when Ollama is down and leaves the remaining weeks to resume", async () => {
    const { db, planId } = setup();
    const down = Object.assign(new TypeError("fetch failed"), {
      cause: new Error("connect ECONNREFUSED 127.0.0.1:11434"),
    });
    const { prepared } = answering([down]);
    await generatePlan(planId, { prepared, signal: new AbortController().signal }, db);

    expect(generation(db, planId)).toMatchObject({ status: "error", done: 0, error: "Ollama is not reachable" });
    expect((getPlan(planId, db)!.skeleton as PlanSkeleton).weeks.every((w) => w.gen === "pending")).toBe(true);
  });

  it("can be cancelled between weeks", async () => {
    const { db, planId } = setup();
    const controller = new AbortController();
    controller.abort();
    await generatePlan(planId, { prepared: answering(["{}"]).prepared, signal: controller.signal }, db);
    expect(generation(db, planId)).toMatchObject({ status: "cancelled", done: 0 });
  });
});
