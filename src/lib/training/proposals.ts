import { z } from "zod";
import { SPORTS } from "../metrics/sport";
import { MODELS } from "./plan-params";
import { SPEC_ZONES } from "./workout";

// Changes the coach can suggest to a plan. They are stored as proposals and only change the plan
// when the athlete applies them.

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD");
const work = z.object({
  reps: z.coerce.number().int().min(1).max(30),
  min: z.coerce.number().positive().max(240).optional(),
  km: z.coerce.number().positive().max(100).optional(),
  zone: z.enum(SPEC_ZONES),
  recMin: z.coerce.number().min(0).max(15).optional(),
});

export const proposalOp = z.discriminatedUnion("op", [
  z.object({ op: z.literal("move"), workoutId: z.coerce.number().int(), toDate: DATE }),
  z.object({
    op: z.literal("update"),
    workoutId: z.coerce.number().int(),
    min: z.coerce.number().int().min(5).max(600).optional(),
    kind: z.string().trim().min(1).max(20).optional(),
    title: z.string().trim().min(1).max(80).optional(),
    intensity: z.enum(["low", "moderate", "high"]).optional(),
    work: work.nullable().optional(),
    // Why the change: kept as the session's rationale.
    why: z.string().trim().max(300).optional(),
  }),
  z.object({ op: z.literal("skip"), workoutId: z.coerce.number().int() }),
  z.object({
    op: z.literal("add"),
    date: DATE,
    sport: z.enum(SPORTS),
    kind: z.string().trim().min(1).max(20),
    min: z.coerce.number().int().min(5).max(600),
    title: z.string().trim().min(1).max(80),
    intensity: z.enum(["low", "moderate", "high"]).optional(),
    work: work.optional(),
    why: z.string().trim().max(300).optional(),
  }),
  z.object({ op: z.literal("swap"), a: z.coerce.number().int(), b: z.coerce.number().int() }),
  // A different training model or numbers from a week on (plan-params.ts); the plan is rebuilt from then.
  z.object({
    op: z.literal("setParams"),
    fromDate: DATE,
    model: z.enum(MODELS).optional(),
    params: z
      .object({
        growth: z.coerce.number().min(1).max(1.2),
        cutbackEvery: z.coerce.number().int().min(2).max(6),
        cutback: z.coerce.number().min(0.4).max(1),
        longStepMin: z.coerce.number().min(0).max(30),
        longShareMax: z.coerce.number().min(0.2).max(0.6),
        lowShare: z.coerce.number().min(0.5).max(1),
      })
      .partial()
      .optional(),
  }),
]);
export const proposalChanges = z.array(proposalOp).min(1).max(10);

export type ProposalOp = z.infer<typeof proposalOp>;

// The planned workouts a change refers to (none for an added session or a change of model).
export const workoutIdsOf = (c: ProposalOp): number[] =>
  c.op === "swap" ? [c.a, c.b] : c.op === "add" || c.op === "setParams" ? [] : [c.workoutId];
