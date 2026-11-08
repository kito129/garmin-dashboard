import { generateText, type JSONSchema7, jsonSchema, Output } from "ai";
import { z } from "zod";
import { addDays, todayLocal } from "../dates";
import { getDb, type Db } from "../db";
import type { AiInsight } from "../db/schema";
import { aiJobStatus, startAiJob } from "../jobs/ai-job";
import { periodStart } from "../metrics/load";
import { currentFitness } from "../queries/fitness";
import { healthRange } from "../queries/health";
import { getInsight, saveInsight } from "../queries/insights";
import { planWeek } from "../queries/planning";
import { createProposal, listProposals, type ProposalView, proposalView, unknownWorkouts } from "../queries/proposals";
import { proposalOp } from "../training/proposals";
import { readinessFlags, weekForReview } from "../training/review";
import { SPEC_ZONES } from "../training/workout";
import { aiConfig } from "./config";
import { hashOf } from "./hash";
import { LANGUAGE_LABELS } from "./languages";
import { athleteProfile } from "./profile";
import { type PreparedModel, prepareModel } from "./provider";

// 2: execution scores, stand-ins and load completion in the week.
export const REVIEW_VERSION = 2;
const MAX_PROPOSALS = 3;
const CALL_TIMEOUT_MS = 240_000;

const reviewRef = (planId: number, weekStart: string) => `plan:${planId}:${weekStart}`;

const REVIEW_SCHEMA: JSONSchema7 = {
  type: "object",
  properties: {
    summary: { type: "string" },
    proposals: {
      type: "array",
      maxItems: MAX_PROPOSALS,
      items: {
        type: "object",
        properties: {
          summary: { type: "string" },
          changes: {
            type: "array",
            items: {
              type: "object",
              properties: {
                op: { type: "string", enum: ["move", "update", "skip", "add", "swap"] },
                workoutId: { type: "integer" },
                toDate: { type: "string" },
                min: { type: "integer" },
                kind: { type: "string" },
                title: { type: "string" },
                intensity: { type: "string", enum: ["low", "moderate", "high"] },
                date: { type: "string" },
                sport: { type: "string" },
                a: { type: "integer" },
                b: { type: "integer" },
                work: {
                  type: "object",
                  properties: {
                    reps: { type: "integer" },
                    min: { type: "number" },
                    km: { type: "number" },
                    zone: { type: "string", enum: [...SPEC_ZONES] },
                    recMin: { type: "number" },
                  },
                },
              },
              required: ["op"],
            },
          },
        },
        required: ["summary", "changes"],
      },
    },
  },
  required: ["summary"],
};

const answerSchema = z.object({
  summary: z.string().trim().min(1).max(2_000),
  proposals: z
    .array(z.object({ summary: z.string().trim().min(1).max(300), changes: z.array(z.unknown()) }))
    .max(MAX_PROPOSALS)
    .catch([])
    .optional(),
});

export function reviewInput(planId: number, weekStart: string, today: string, db: Db = getDb()) {
  const week = planWeek(planId, weekStart, today, db);
  const next = planWeek(planId, addDays(week.weekStart, 7), today, db);
  const fitness = currentFitness(today, db);
  const health = healthRange(addDays(week.weekEnd, -27), week.weekEnd < today ? week.weekEnd : today, db);
  const flags = readinessFlags(week, health, fitness.load?.tsb ?? null);
  const context = {
    athlete: athleteProfile(fitness),
    week: weekForReview(week),
    flags: flags.map((f) => f.message),
    recovery: {
      sleepScoreAvg7: avg(health.slice(-7).map((d) => d.sleepScore)),
      hrvAvg7Ms: avg(health.slice(-7).map((d) => d.hrvLastNight)),
      restingHrAvg7: avg(health.slice(-7).map((d) => d.restingHr)),
      formTsb: fitness.load ? Math.round(fitness.load.tsb) : null,
    },
    nextWeek: next.days.flatMap((d) =>
      d.workouts.map((w) => ({
        id: w.id,
        date: w.date,
        title: w.title,
        kind: w.kind,
        min: w.durationS ? Math.round(w.durationS / 60) : undefined,
        intensity: w.intensity,
        fixed: w.fixed || undefined,
      })),
    ),
  };
  return { week, next, context, inputHash: hashOf({ v: REVIEW_VERSION, ctx: context }) };
}

function avg(values: (number | null)[]): number | null {
  const v = values.filter((x): x is number => x !== null);
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
}

function instructions(language: string): string {
  return `You are the athlete's endurance coach doing the weekly review of their training plan. You get the week as planned and as done, recovery data, readiness flags computed from their data, and next week's planned workouts with ids.

Write "summary": at most 150 words, Markdown, in ${language}: how the week went (adherence, how well sessions were executed and why, key sessions, training load including unplanned activities, which count toward the plan too), what the recovery data says, and what to keep in mind next week. Use only numbers from the data and keep their units: minutes are time, training load is Garmin's load score. A session done by another sport (standIn) counts as done. An unplanned activity with countsTowardWeekOf belongs to that other week: it is not in this week's load.

Then "proposals": up to ${MAX_PROPOSALS} concrete changes to next week, only if the data calls for them (missed key sessions, flags, fatigue, a much lighter or heavier week than planned). Each has a short "summary" (why) and "changes" using next week's workout ids: {"op":"move","workoutId":1,"toDate":"YYYY-MM-DD"}, {"op":"update","workoutId":1,"min":40,"intensity":"low"}, {"op":"skip","workoutId":1}, {"op":"swap","a":1,"b":2}, {"op":"add","date":"YYYY-MM-DD","sport":"running","kind":"easy","min":30,"title":"Easy run"}. Never touch fixed sessions. An empty list is fine when the plan still fits.`;
}

export async function runReview(
  planId: number,
  weekStart: string,
  { prepared, signal, today = todayLocal() }: { prepared: PreparedModel; signal: AbortSignal; today?: string },
  db: Db = getDb(),
) {
  const { week, next, context, inputHash } = reviewInput(planId, weekStart, today, db);
  const cfg = aiConfig(db);
  const result = await generateText({
    model: prepared.model,
    instructions: instructions(LANGUAGE_LABELS[cfg.language]),
    prompt: JSON.stringify(context),
    output: Output.object({ schema: jsonSchema(REVIEW_SCHEMA) }),
    temperature: 0.4,
    abortSignal: AbortSignal.any([signal, AbortSignal.timeout(CALL_TIMEOUT_MS)]),
  });
  const answer = answerSchema.parse(result.output);
  saveInsight(
    {
      scope: "week",
      ref: reviewRef(planId, week.weekStart),
      content: answer.summary,
      model: prepared.name,
      promptVersion: REVIEW_VERSION,
      inputHash,
    },
    db,
  );

  // Only well-formed changes to next week's workouts become proposals; the rest is dropped.
  const nextIds = new Set(next.days.flatMap((d) => d.workouts.map((w) => w.id)));
  for (const p of answer.proposals ?? []) {
    const changes = p.changes.flatMap((c) => {
      const parsed = proposalOp.safeParse(c);
      return parsed.success ? [parsed.data] : [];
    });
    const touches = changes.flatMap((c) => (c.op === "swap" ? [c.a, c.b] : c.op === "add" ? [] : [c.workoutId]));
    if (!changes.length || touches.some((id) => !nextIds.has(id)) || unknownWorkouts(planId, changes, db).length)
      continue;
    createProposal({ planId, origin: "review", summary: p.summary, changes, weekStart: week.weekStart }, db);
  }
}

export async function startReview(planId: number, weekStart: string, db: Db = getDb()) {
  const prepared = await prepareModel({}, aiConfig(db));
  const start = periodStart(weekStart, "week");
  return startAiJob(
    { kind: "review", ref: reviewRef(planId, start), label: `Reviewing the week of ${start}` },
    (job) => runReview(planId, start, { prepared, signal: job.signal }, db),
    db,
  );
}

export type ReviewState = { insight: AiInsight | null; stale: boolean; running: boolean; proposals: ProposalView[] };

export function reviewState(planId: number, weekStart: string, db: Db = getDb(), today = todayLocal()): ReviewState {
  const start = periodStart(weekStart, "week");
  const insight = getInsight("week", reviewRef(planId, start), db);
  const job = aiJobStatus(db);
  return {
    insight,
    stale: insight ? insight.inputHash !== reviewInput(planId, start, today, db).inputHash : false,
    running: job?.kind === "review" && job.ref === reviewRef(planId, start),
    proposals: listProposals(planId, null, db)
      .filter((p) => p.origin === "review" && p.weekStart === start)
      .map((p) => proposalView(p, db)),
  };
}
