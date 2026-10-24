import { z } from "zod";
import { SPORTS } from "../metrics/sport";
import { specSchema, stepsSchema } from "./workout";

// Client-safe shapes for goals, plans and workouts, shared by the API routes and the forms.

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
export const GOAL_SPORTS = [...SPORTS, "multisport"] as const;

export const goalInput = z.object({
  name: z.string().trim().min(1).max(80),
  sport: z.enum(GOAL_SPORTS),
  eventDate: DATE,
  distanceM: z.number().positive().max(1_000_000).nullish(),
  elevGainM: z.number().min(0).max(20_000).nullish(),
  targetTimeS: z.number().positive().max(1_000_000).nullish(),
  priority: z.enum(["A", "B", "C"]).default("A"),
  notes: z.string().trim().max(2_000).nullish(),
  resultActivityId: z.number().int().nullish(),
});
export const goalPatch = goalInput.partial();
export type GoalInput = z.infer<typeof goalInput>;

export const planInput = z
  .object({
    name: z.string().trim().min(1).max(80),
    goalId: z.number().int().nullish(),
    startDate: DATE,
    endDate: DATE,
  })
  .refine((p) => p.endDate >= p.startDate, { message: "The plan must end after it starts", path: ["endDate"] });
export const planPatch = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  goalId: z.number().int().nullish(),
  startDate: DATE.optional(),
  endDate: DATE.optional(),
});
export type PlanInput = z.infer<typeof planInput>;

export const workoutInput = z.object({
  date: DATE,
  slot: z.number().int().min(0).max(9).optional(),
  sport: z.enum(SPORTS),
  kind: z.string().trim().min(1).max(20),
  title: z.string().trim().min(1).max(80),
  description: z.string().trim().max(1_000).nullish(),
  spec: specSchema.nullish(),
  steps: stepsSchema.nullish(),
  durationS: z.number().positive().max(36_000).nullish(),
  distanceM: z.number().positive().max(500_000).nullish(),
  intensity: z.enum(["low", "moderate", "high"]).default("low"),
  fixed: z.boolean().default(false),
  status: z.enum(["planned", "skipped"]).default("planned"),
  activityId: z.number().int().nullish(),
});
export const workoutPatch = workoutInput.partial();
export type WorkoutInput = z.infer<typeof workoutInput>;
