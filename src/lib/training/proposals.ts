import { z } from "zod";
import { SPORTS } from "../metrics/sport";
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
  }),
  z.object({ op: z.literal("swap"), a: z.coerce.number().int(), b: z.coerce.number().int() }),
]);
export const proposalChanges = z.array(proposalOp).min(1).max(10);

export type ProposalOp = z.infer<typeof proposalOp>;
