import { generateText, type JSONSchema7, jsonSchema, NoObjectGeneratedError, Output } from "ai";
import { z } from "zod";
import { addDays, todayLocal } from "../dates";
import { getDb, type Db } from "../db";
import type { AiInsight } from "../db/schema";
import { aiJobStatus, startAiJob } from "../jobs/ai-job";
import { periodStart } from "../metrics/load";
import { currentFitness } from "../queries/fitness";
import { healthRange } from "../queries/health";
import { getInsight, saveInsight } from "../queries/insights";
import { injuryOverview } from "../queries/injuries";
import { planWeek } from "../queries/planning";
import { getGoal, getPlan } from "../queries/plans";
import type { ProposalView } from "../contract/plans";
import { createProposal, listProposals, proposalView, unknownWorkouts } from "../queries/proposals";
import { proposalOp, workoutIdsOf } from "../training/proposals";
import { MODEL_LABEL, MODELS } from "../training/plan-params";
import { readinessFlags, weekForReview } from "../training/review";
import type { PlanSkeleton } from "../training/skeleton";
import { SPEC_ZONES } from "../training/workout";
import { aiConfig } from "./config";
import { hashOf } from "./hash";
import { LANGUAGE_LABELS } from "./languages";
import { athleteProfile } from "./profile";
import { type PreparedModel, prepareModel } from "./provider";

// 2: execution scores, stand-ins and load completion in the week.
// 3: the race ahead, the training model, injuries and risk, more recovery data, form as of the week,
// a reason per change and changes of model.
export const REVIEW_VERSION = 3;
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
                op: { type: "string", enum: ["move", "update", "skip", "add", "swap", "setParams"] },
                why: { type: "string" },
                fromDate: { type: "string" },
                model: { type: "string", enum: [...MODELS] },
                params: {
                  type: "object",
                  properties: {
                    growth: { type: "number" },
                    cutbackEvery: { type: "integer" },
                    cutback: { type: "number" },
                    longStepMin: { type: "number" },
                    longShareMax: { type: "number" },
                    lowShare: { type: "number" },
                  },
                },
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
  // Everything as of the end of the reviewed week, so a past week's review does not go stale every day.
  const asOf = week.weekEnd < today ? week.weekEnd : today;
  const fitness = currentFitness(asOf, db);
  const health = healthRange(addDays(week.weekEnd, -27), asOf, db);
  const flags = readinessFlags(week, health, fitness.load?.tsb ?? null);
  const plan = getPlan(planId, db);
  const nextSkeleton =
    (plan?.skeleton as PlanSkeleton | null)?.weeks.find((w) => w.weekStart === next.weekStart) ?? null;
  const { injuries, risk } = injuryOverview(asOf, db);
  // A season names each week's race; a plan toward one race has it as the plan's goal.
  const planGoal = plan?.goalId ? getGoal(plan.goalId, db) : null;
  const raceAhead = nextSkeleton?.goal ?? (planGoal && planGoal.eventDate >= next.weekStart ? planGoal : null);
  const last7 = health.slice(-7);
  // avg rounds, so average tenths of an hour.
  const sleepTenths = avg(last7.map((d) => (d.sleepSeconds ? d.sleepSeconds / 360 : null)));
  const context = {
    athlete: athleteProfile(fitness),
    week: weekForReview(week),
    flags: flags.map((f) => f.message),
    recovery: {
      sleepScoreAvg7: avg(last7.map((d) => d.sleepScore)),
      sleepHoursAvg7: sleepTenths === null ? null : sleepTenths / 10,
      hrvAvg7Ms: avg(last7.map((d) => d.hrvLastNight)),
      hrvBaselineMs: fitness.hrv?.baselineLow ? `${fitness.hrv.baselineLow}-${fitness.hrv.baselineHigh}` : null,
      restingHrAvg7: avg(last7.map((d) => d.restingHr)),
      bodyBatteryMaxAvg7: avg(last7.map((d) => d.bodyBatteryMax)),
      stressAvg7: avg(last7.map((d) => d.stressAvg)),
      fitnessCtl: fitness.load ? Math.round(fitness.load.ctl) : null,
      formTsb: fitness.load ? Math.round(fitness.load.tsb) : null,
    },
    injury: risk.injury
      ? {
          what: `${risk.injury.side ?? ""} ${risk.injury.area}: ${risk.injury.kind}`.trim(),
          status: risk.injury.status,
          // Pain logged after the week ended stays out of its review.
          lastPain: injuries.find((i) => i.id === risk.injury!.id)?.pain.find((p) => p.date <= asOf) ?? null,
        }
      : null,
    riskSignals: risk.signals
      .filter((s) => s.level !== "ok")
      .map((s) => ({ what: s.label, value: s.value, level: s.level, note: s.note })),
    limits: { longestRunKm30d: km(risk.limits.longest30M), maxNextRunKm: km(risk.limits.maxNextRunM) },
    nextWeekPlan: nextSkeleton && {
      raceAhead: raceAhead ? `${raceAhead.name} on ${raceAhead.eventDate}` : undefined,
      phase: nextSkeleton.phase,
      easier: nextSkeleton.cutback || undefined,
      model: MODEL_LABEL[nextSkeleton.model ?? "classic"],
    },
    nextWeek: next.days.flatMap((d) =>
      d.workouts.map((w) => ({
        id: w.id,
        date: w.date,
        sport: w.sport,
        title: w.title,
        kind: w.kind,
        min: w.durationS ? Math.round(w.durationS / 60) : undefined,
        intensity: w.intensity,
        fixed: w.fixed || undefined,
        why: w.rationale?.purpose,
      })),
    ),
  };
  return { week, next, context, inputHash: hashOf({ v: REVIEW_VERSION, ctx: context }) };
}

const km = (m: number | null) => (m === null ? null : Math.round(m / 100) / 10);

function avg(values: (number | null)[]): number | null {
  const v = values.filter((x): x is number => x !== null);
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
}

function instructions(language: string): string {
  return `You are the athlete's endurance coach doing the weekly review of their training plan. You get the week as planned and as done, recovery data, readiness flags computed from their data, and next week's planned workouts with ids.

Write "summary": at most 150 words, Markdown, in ${language}: how the week went (adherence, how well sessions were executed and why, key sessions, training load including unplanned activities, which count toward the plan too), what the recovery data says, and what to keep in mind next week. Use only numbers from the data and keep their units: minutes are time, training load is Garmin's load score. A session done by another sport (standIn) counts as done. An unplanned activity with countsTowardWeekOf belongs to that other week: it is not in this week's load.

Take into account the injury (if any), its pain and the risk signals: while an injury is not resolved, no run may be longer than maxNextRunKm, and pain above 2/10 or rising means less load.

Then "proposals": up to ${MAX_PROPOSALS} concrete changes to next week, only if the data calls for them (missed key sessions, flags, fatigue, pain, risk signals, a much lighter or heavier week than planned). Each has a short "summary" (why) and "changes" using next week's workout ids, each with a one-sentence "why" naming the numbers behind it: {"op":"move","workoutId":1,"toDate":"YYYY-MM-DD","why":"..."}, {"op":"update","workoutId":1,"min":40,"intensity":"low","why":"..."}, {"op":"skip","workoutId":1,"why":"..."}, {"op":"swap","a":1,"b":2}, {"op":"add","date":"YYYY-MM-DD","sport":"running","kind":"easy","min":30,"title":"Easy run","why":"..."} with a date in next week. When the whole plan needs a different approach (for example back to easy running after pain, or a slower ramp), use {"op":"setParams","fromDate":"YYYY-MM-DD","model":"return","params":{"growth":1.05}} with fromDate in next week; models: ${MODELS.join(", ")}. Never touch fixed sessions. An empty list is fine when the plan still fits.`;
}

export async function runReview(
  planId: number,
  weekStart: string,
  { prepared, signal, today = todayLocal() }: { prepared: PreparedModel; signal: AbortSignal; today?: string },
  db: Db = getDb(),
) {
  const { week, next, context, inputHash } = reviewInput(planId, weekStart, today, db);
  const cfg = aiConfig(db);
  // The answer as read, or what was wrong with it: no JSON at all, or JSON of the wrong shape.
  const ask = async (prompt: string, temperature: number) => {
    try {
      const result = await generateText({
        model: prepared.model,
        instructions: instructions(LANGUAGE_LABELS[cfg.language]),
        prompt,
        output: Output.object({ schema: jsonSchema(REVIEW_SCHEMA) }),
        temperature,
        abortSignal: AbortSignal.any([signal, AbortSignal.timeout(CALL_TIMEOUT_MS)]),
      });
      const parsed = answerSchema.safeParse(result.output);
      return parsed.success ? { answer: parsed.data } : { problem: parsed.error.issues[0]?.message ?? "wrong shape" };
    } catch (e) {
      if (NoObjectGeneratedError.isInstance(e)) return { problem: "it was not the JSON asked for" };
      throw e;
    }
  };
  // A malformed answer gets one more try, told what was wrong.
  let reply = await ask(JSON.stringify(context), 0.4);
  if (!reply.answer)
    reply = await ask(
      `${JSON.stringify(context)}\n\nYour previous answer could not be used (${reply.problem}). Answer again with the JSON asked for.`,
      0.2,
    );
  if (!reply.answer) throw new Error("The coach's answer could not be read twice in a row");
  const answer = reply.answer;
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
  const inNextWeek = (date: string) => date >= next.weekStart && date <= next.weekEnd;
  for (const p of answer.proposals ?? []) {
    const changes = p.changes.flatMap((c) => {
      const parsed = proposalOp.safeParse(c);
      return parsed.success ? [parsed.data] : [];
    });
    const touches = changes.flatMap(workoutIdsOf);
    // Added sessions and changes of model belong to next week, no other.
    const outside = changes.some((c) => {
      const date = c.op === "add" ? c.date : c.op === "setParams" ? c.fromDate : null;
      return date !== null && !inNextWeek(date);
    });
    if (
      !changes.length ||
      outside ||
      touches.some((id) => !nextIds.has(id)) ||
      unknownWorkouts(planId, changes, db).length
    )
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
