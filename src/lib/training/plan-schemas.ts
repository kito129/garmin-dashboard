import { z } from "zod";
import { MODELS } from "./plan-params";
import { SPORTS } from "../metrics/sport";
import { specSchema, stepsSchema } from "./workout";

// Client-safe shapes for goals, plans and workouts, shared by the API routes and the forms.

export const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
export const GOAL_SPORTS = [...SPORTS, "multisport"] as const;

const goalFields = z.object({
  name: z.string().trim().min(1).max(80),
  sport: z.enum(GOAL_SPORTS),
  eventDate: DATE,
  distanceM: z.number().positive().max(1_000_000).nullish(),
  elevGainM: z.number().min(0).max(20_000).nullish(),
  targetTimeS: z.number().positive().max(1_000_000).nullish(),
  priority: z.enum(["A", "B", "C"]),
  notes: z.string().trim().max(2_000).nullish(),
  resultActivityId: z.number().int().nullish(),
  referenceActivityId: z.number().int().nullish(),
  dateStatus: z.enum(["confirmed", "tentative"]),
});
export const goalInput = goalFields.extend({
  priority: goalFields.shape.priority.default("A"),
  dateStatus: goalFields.shape.dateStatus.default("confirmed"),
});
// A patch states only what changes: defaults inside .partial() would reset priority and date status.
export const goalPatch = goalFields.partial();
export type GoalInput = z.input<typeof goalInput>;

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
// Zod applies defaults inside .partial(), so a patch that only links an activity would also reset
// intensity, fixed and status; the patch states those fields without defaults.
export const workoutPatch = workoutInput
  .extend({
    intensity: z.enum(["low", "moderate", "high"]),
    fixed: z.boolean(),
    status: z.enum(["planned", "skipped"]),
    // Unlink this activity and never match it to the workout again.
    excludeActivityId: z.number().int(),
  })
  .partial();
export type WorkoutPatch = z.infer<typeof workoutPatch>;
export type WorkoutInput = z.infer<typeof workoutInput>;

// --- Plan builder (wizard) answers ---------------------------------------------------------------

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

export const fixedSession = z.object({
  day: z.number().int().min(0).max(6), // 0 = Monday
  sport: z.enum(SPORTS),
  kind: z.string().trim().min(1).max(20),
  title: z.string().trim().min(1).max(60),
  minutes: z.number().int().min(10).max(300),
  intensity: z.enum(["low", "moderate", "high"]),
});

// Where sessions go, learned from your history (training/habits.ts) and editable in the builder.
export const planPreferences = z.object({
  qualityDays: z.array(z.number().int().min(0).max(6)).max(7),
  qualityPlace: z.string().trim().max(60).nullable(),
  supportDays: z.partialRecord(z.enum(SPORTS), z.array(z.number().int().min(0).max(6)).max(7)),
  supportPlace: z.partialRecord(z.enum(SPORTS), z.string().trim().max(60)),
});

export const planInputs = z.object({
  // Most minutes you can train each day, Monday to Sunday; 0 means not available.
  availability: z.array(z.number().int().min(0).max(600)).length(7),
  longDay: z.number().int().min(0).max(6),
  // Other sports to keep in the plan, with how many sessions a week.
  support: z.array(z.object({ sport: z.enum(SPORTS), sessionsPerWeek: z.number().int().min(1).max(7) })).max(5),
  strength: z.number().int().min(0).max(3), // sessions a week
  mobility: z.number().int().min(0).max(5),
  fixed: z.array(fixedSession).max(10), // commitments the plan works around, e.g. padel
  constraints: z.string().trim().max(400).default(""),
  preferences: planPreferences.optional(),
  // A season: the goals of the year, in any order. Without it the plan works toward its one goal.
  goalIds: z.array(z.number().int()).max(8).optional(),
  // The training model (plan-params.ts) and single values changed by hand or by the AI reviewer.
  model: z.enum([...MODELS, "auto"]).optional(),
  params: z
    .object({
      growth: z.number().min(1).max(1.2),
      cutbackEvery: z.number().int().min(2).max(6),
      cutback: z.number().min(0.4).max(1),
      longStepMin: z.number().min(0).max(30),
      longShareMax: z.number().min(0.2).max(0.6),
      lowShare: z.number().min(0.5).max(1),
    })
    .partial()
    .optional(),
});

export type FixedSession = z.infer<typeof fixedSession>;
export type PlanInputs = z.infer<typeof planInputs>;
