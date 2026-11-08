import { generateText, type JSONSchema7, jsonSchema, Output } from "ai";
import { z } from "zod";
import { addDays } from "../dates";
import { getDb, type Db } from "../db";
import { startAiJob } from "../jobs/ai-job";
import { SPORT_LABELS, SPORTS, type Sport } from "../metrics/sport";
import { formatMinutes } from "../metrics/units";
import { saveWeek, validateDrafts, type WeekContext, weekContext } from "../queries/plan-builder";
import { getPlan, listWorkouts, updatePlan } from "../queries/plans";
import { WEEKDAYS } from "../training/plan-schemas";
import type { PlanSkeleton } from "../training/skeleton";
import { templateWeek } from "../training/templates";
import type { DraftWorkout } from "../training/validate";
import { DEFAULT_INTENSITY, KIND_LABELS, SPEC_ZONES, type WorkoutSpec } from "../training/workout";
import { aiConfig } from "./config";
import { describeAiError } from "./errors";
import { LANGUAGE_LABELS } from "./languages";
import { athleteProfile } from "./profile";
import { goalLine, PLAN_WEEK_INSTRUCTIONS, rationalePrompt, weekPrompt } from "./prompts/plan-week";
import { type PreparedModel, prepareModel } from "./provider";

// Writes a plan week by week with the AI coach. Each week starts from the template draft; the
// model may improve it, its answer is checked against the rules and sent back with the errors up
// to twice, and if it still fails the draft is kept. Progress is saved after every week, so an
// interrupted job resumes where it stopped.

export type GenerationState = {
  status: "running" | "done" | "error" | "cancelled";
  done: number;
  total: number;
  model: string;
  startedAt: number;
  heartbeat: number;
  finishedAt?: number;
  error?: string;
  hint?: string;
  fallbacks: number; // weeks where the template draft was kept
};

const RETRIES = 2;
const CALL_TIMEOUT_MS = 240_000;

// What the model is asked for, as a JSON schema for Ollama's structured output.
const WEEK_JSON_SCHEMA: JSONSchema7 = {
  type: "object",
  properties: {
    sessions: {
      type: "array",
      maxItems: 12,
      items: {
        type: "object",
        properties: {
          day: { type: "string", enum: [...WEEKDAYS] },
          sport: { type: "string", enum: [...SPORTS] },
          kind: { type: "string" },
          min: { type: "integer", minimum: 10, maximum: 300 },
          title: { type: "string" },
          why: { type: "string" },
          work: {
            type: "object",
            properties: {
              reps: { type: "integer", minimum: 1, maximum: 20 },
              min: { type: "number" },
              km: { type: "number" },
              zone: { type: "string", enum: [...SPEC_ZONES] },
              recMin: { type: "number" },
            },
            required: ["reps", "zone"],
          },
        },
        required: ["day", "sport", "kind", "min", "title"],
      },
    },
    note: { type: "string" },
  },
  required: ["sessions"],
};

// The answer is read leniently: numbers as strings, different capitalisation, extra keys.
const lower = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() : v);
const dayOf = (v: unknown) =>
  typeof v === "string" ? WEEKDAYS.find((d) => d.toLowerCase() === v.trim().slice(0, 3).toLowerCase()) : v;
const zoneOf = (v: unknown) =>
  typeof v === "string" ? SPEC_ZONES.find((z) => z.toLowerCase() === v.trim().toLowerCase()) : v;
const sessionSchema = z.object({
  day: z.preprocess(dayOf, z.enum(WEEKDAYS)),
  sport: z.preprocess(lower, z.enum(SPORTS)),
  kind: z.preprocess(lower, z.string().min(1).max(20)),
  min: z.coerce.number().min(5).max(600).transform(Math.round),
  title: z.string().trim().max(80).catch(""),
  // One sentence on why the session is there, kept as its rationale.
  why: z.string().trim().max(300).optional().catch(undefined),
  work: z
    .object({
      reps: z.coerce.number().int().min(1).max(30),
      min: z.coerce.number().positive().max(240).optional().catch(undefined),
      km: z.coerce.number().positive().max(100).optional().catch(undefined),
      zone: z.preprocess(zoneOf, z.enum(SPEC_ZONES)),
      recMin: z.coerce.number().min(0).max(15).optional().catch(undefined),
    })
    .refine((w) => w.min !== undefined || w.km !== undefined)
    .nullish()
    .catch(null),
});
export const weekAnswer = z.object({
  sessions: z.array(sessionSchema).max(16),
  note: z.string().max(400).optional().catch(undefined),
});
export type WeekAnswer = z.infer<typeof weekAnswer>;

const QUALITY_INTENSITY = "high" as const;

export function answerToDrafts(answer: WeekAnswer, c: WeekContext): DraftWorkout[] {
  return answer.sessions.map((s) => {
    const work = s.work ?? undefined;
    const spec: WorkoutSpec = {
      sport: s.sport,
      kind: s.kind,
      min: Math.min(600, Math.max(5, s.min)),
      ...(work ? { work } : {}),
    };
    return {
      date: addDays(c.week.weekStart, WEEKDAYS.indexOf(s.day)),
      sport: s.sport,
      kind: s.kind,
      title: s.title || KIND_LABELS[s.kind] || SPORT_LABELS[s.sport],
      durationS: spec.min * 60,
      intensity: work ? QUALITY_INTENSITY : (DEFAULT_INTENSITY[s.kind] ?? "low"),
      fixed: false,
      spec,
      ...(s.why ? { why: s.why } : {}),
    };
  });
}

function promptFor(c: WeekContext, draft: DraftWorkout[], violations: string[], db: Db) {
  const t = c.week.targets;
  const goalSport = c.skeleton.goalSport;
  const previous = c.skeleton.weeks[c.index - 1];
  const lastWeek = previous
    ? listWorkouts(c.plan.id, { from: previous.weekStart, to: addDays(previous.weekStart, 6) }, db).map(
        (w) => ({ ...w, steps: w.steps }) as DraftWorkout,
      )
    : [];
  const fixedLines = (day: number) =>
    c.inputs.fixed
      .filter((f) => f.day === day)
      .map((f) => `fixed: ${f.title} ${f.minutes} min (${f.intensity === "high" ? "hard" : f.intensity})`);
  const sports = [
    ...new Set<Sport>([
      ...(goalSport ? [goalSport] : []),
      ...c.inputs.support.map((s) => s.sport),
      ...(c.inputs.strength ? ["strength" as Sport] : []),
      ...(c.inputs.mobility ? ["mindbody" as Sport] : []),
    ]),
  ];
  const support = Object.entries(t.support).map(
    ([sport, min]) => `${SPORT_LABELS[sport as Sport].toLowerCase()} ${min} min`,
  );
  const flexible = draft.filter((d) => !d.fixed && d.kind !== "race");
  return weekPrompt({
    profile: athleteProfile(c.fitness),
    goalLine: goalLine(c.goal, c.template.trail),
    weekLine: `Week ${c.week.index} of ${c.skeleton.weeks.length}, ${c.week.phase} phase${c.week.cutback ? ", an easier week" : ""}${c.week.raceWeek ? ", race week (the race is added automatically)" : ""}, starting ${c.week.weekStart}.`,
    targetsLine: [
      goalSport
        ? `${SPORT_LABELS[goalSport].toLowerCase()} ${t.goalMin} min, long session ${t.longMin} min${t.longClimbM ? ` with about ${t.longClimbM} m of climbing` : ""}`
        : null,
      `${t.quality} quality session${t.quality === 1 ? "" : "s"}`,
      t.strength.sessions ? `strength ${t.strength.sessions}×${t.strength.min} min` : null,
      t.mobility.sessions ? `mobility ${t.mobility.sessions}×${t.mobility.min} min` : null,
      ...support,
    ]
      .filter(Boolean)
      .join(", "),
    calendar: WEEKDAYS.map(
      (day, i) =>
        `${day}: ${c.inputs.availability[i] ? `≤${c.inputs.availability[i]} min` : "not available"}${fixedLines(i).length ? ` · ${fixedLines(i).join(" · ")}` : ""}`,
    ),
    placed: (c.template.placed ?? []).filter((p) => !p.fixed),
    lastWeek,
    lastWeekStart: previous?.weekStart ?? null,
    draft: flexible,
    weekStart: c.week.weekStart,
    sports,
    maxQuality: t.quality,
    constraints: c.inputs.constraints,
    injuryRunCapMin: c.injuryRunCapMin,
    violations,
  });
}

export async function generateWeek(c: WeekContext, prepared: PreparedModel, signal: AbortSignal, db: Db = getDb()) {
  const draft = templateWeek(c.week, c.template);
  const automatic = draft.filter((d) => d.fixed || d.kind === "race");
  let violations: string[] = [];
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    const result = await generateText({
      model: prepared.model,
      instructions: PLAN_WEEK_INSTRUCTIONS,
      prompt: promptFor(c, draft, violations, db),
      output: Output.object({ schema: jsonSchema(WEEK_JSON_SCHEMA) }),
      temperature: 0.5,
      abortSignal: AbortSignal.any([signal, AbortSignal.timeout(CALL_TIMEOUT_MS)]),
    }).catch((e) => {
      if (signal.aborted) throw e;
      // A malformed answer counts as a failed attempt; a dead server ends the job.
      const info = describeAiError(e);
      if (info.code !== "unknown") throw e;
      return null;
    });
    const parsed = result ? weekAnswer.safeParse(result.output) : null;
    if (!parsed?.success) {
      violations = ["The answer was not valid JSON in the requested shape."];
      console.warn(
        `[plan] week ${c.week.weekStart}, attempt ${attempt + 1}: unusable answer`,
        parsed?.error?.issues.slice(0, 3) ?? "no output",
      );
      continue;
    }
    const drafts = [...automatic, ...answerToDrafts(parsed.data, c)];
    const check = validateDrafts(drafts, c);
    if (!check.errors.length) return { drafts, gen: "ai" as const, violations: [], note: parsed.data.note ?? null };
    violations = check.errors;
    console.warn(`[plan] week ${c.week.weekStart}, attempt ${attempt + 1}: ${check.errors.join(" | ")}`);
  }
  // The model could not satisfy the rules: keep the template draft, which does.
  return { drafts: draft, gen: "template" as const, violations: validateDrafts(draft, c).errors, note: null };
}

function setGeneration(planId: number, patch: Partial<GenerationState>, db: Db) {
  const plan = getPlan(planId, db);
  if (!plan) return;
  updatePlan(
    planId,
    { generation: { ...(plan.generation as GenerationState | null), ...patch, heartbeat: Date.now() } },
    db,
  );
}

async function writeRationale(planId: number, prepared: PreparedModel, signal: AbortSignal, db: Db) {
  const plan = getPlan(planId, db)!;
  const skeleton = plan.skeleton as PlanSkeleton;
  const phases = skeleton.weeks
    .map(
      (w) =>
        `${w.index}:${w.phase}${w.cutback ? "(easier)" : ""} ${formatMinutes(w.targets.totalMin * 60)} long ${w.targets.longMin}`,
    )
    .join("; ");
  const goal = weekContext(plan, skeleton.weeks[0].weekStart, db).goal;
  const summary = `Plan "${plan.name}" toward ${goalLine(goal, skeleton.trail)} Weeks: ${phases}. Fixed: ${(plan.inputs as { fixed: { title: string; day: number }[] }).fixed.map((f) => `${f.title} on ${WEEKDAYS[f.day]}`).join(", ") || "none"}.`;
  const result = await generateText({
    model: prepared.model,
    prompt: rationalePrompt(summary, LANGUAGE_LABELS[aiConfig(db).language]),
    temperature: 0.5,
    abortSignal: AbortSignal.any([signal, AbortSignal.timeout(CALL_TIMEOUT_MS)]),
  });
  if (result.text.trim()) updatePlan(planId, { rationale: result.text.trim() }, db);
}

// Generates the given weeks (default: every week not written yet) in order.
export async function generatePlan(
  planId: number,
  {
    prepared,
    signal,
    weeks,
    progress,
  }: {
    prepared: PreparedModel;
    signal: AbortSignal;
    weeks?: string[];
    progress?: (done: number, total: number) => void;
  },
  db: Db = getDb(),
) {
  const plan = getPlan(planId, db)!;
  const skeleton = plan.skeleton as PlanSkeleton;
  const todo = skeleton.weeks
    .filter((w) => (weeks ? weeks.includes(w.weekStart) : w.gen === "pending"))
    .map((w) => w.weekStart);
  const state: GenerationState = {
    status: "running",
    done: 0,
    total: todo.length,
    model: prepared.name,
    startedAt: Date.now(),
    heartbeat: Date.now(),
    fallbacks: 0,
  };
  setGeneration(planId, state, db);
  try {
    for (const weekStart of todo) {
      if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
      const c = weekContext(getPlan(planId, db)!, weekStart, db);
      const week = await generateWeek(c, prepared, signal, db);
      saveWeek(c, week.drafts, week.gen, week.violations, db, week.note);
      state.done += 1;
      if (week.gen === "template") state.fallbacks += 1;
      setGeneration(planId, { done: state.done, fallbacks: state.fallbacks }, db);
      progress?.(state.done, state.total);
    }
    if (!weeks)
      await writeRationale(planId, prepared, signal, db).catch((e) => console.warn("[plan] rationale failed:", e));
    setGeneration(planId, { status: "done", finishedAt: Date.now() }, db);
  } catch (e) {
    const cancelled = signal.aborted;
    const info = describeAiError(e, prepared.name);
    setGeneration(
      planId,
      {
        status: cancelled ? "cancelled" : "error",
        finishedAt: Date.now(),
        ...(cancelled ? {} : { error: info.message, hint: info.hint }),
      },
      db,
    );
  }
}

// Starts generating in the background under the shared AI job lease.
export async function startPlanGeneration(planId: number, weeks?: string[], db: Db = getDb()) {
  const prepared = await prepareModel({}, aiConfig(db));
  const plan = getPlan(planId, db)!;
  return startAiJob(
    { kind: "plan", ref: `plan:${planId}`, label: `Writing “${plan.name}”` },
    (job) => generatePlan(planId, { prepared, signal: job.signal, weeks, progress: job.progress }, db),
    db,
  );
}
