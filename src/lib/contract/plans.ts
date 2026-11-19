import { z } from "zod";
import { MODELS, paramsPatch } from "../training/plan-params";
import { DATE_RE } from "../dates";
import type { ProjectedDay } from "../metrics/load";
import { SPORTS, type Sport } from "../metrics/sport";
import type { WorkoutState } from "../training/compliance";
import type { Intensity } from "../training/estimate";
import type { TallyWithRates } from "../training/evaluate";
import type { Execution } from "../training/execution";
import type { Match } from "../training/match";
import type { ProposalOp } from "../training/proposals";
import type { WorkoutRationale } from "../training/rationale";
import { specSchema, stepsSchema, type WorkoutSpec, type WorkoutStep } from "../training/workout";

// Client-safe shapes for goals, plans and workouts, shared by the API routes and the forms.

export const DATE = z.string().regex(DATE_RE, "Use YYYY-MM-DD");
export const GOAL_SPORTS = [...SPORTS, "multisport"] as const;

const goalFields = z.object({
  name: z.string().trim().min(1, "Name the goal").max(80, "Use at most 80 characters"),
  sport: z.enum(GOAL_SPORTS),
  eventDate: DATE,
  distanceM: z.number().positive("The distance must be above 0").max(1_000_000, "The distance is too long").nullish(),
  elevGainM: z.number().min(0, "The elevation gain cannot be negative").max(20_000, "Use at most 20,000 m").nullish(),
  targetTimeS: z
    .number()
    .positive("The target time must be above 0")
    .max(1_000_000, "The target time is too long")
    .nullish(),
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
    name: z.string().trim().min(1, "Give the plan a name").max(80, "Use at most 80 characters"),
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
  status: z.enum(["active", "archived"]).optional(),
});
export const proposalPatch = z.object({ status: z.enum(["applied", "dismissed"]) });
export type PlanInput = z.infer<typeof planInput>;

export const workoutInput = z.object({
  date: DATE,
  slot: z.number().int().min(0).max(9).optional(),
  sport: z.enum(SPORTS),
  kind: z.string().trim().min(1).max(20),
  title: z.string().trim().min(1, "Give the workout a title").max(80, "Use at most 80 characters"),
  description: z.string().trim().max(1_000).nullish(),
  spec: specSchema.nullish(),
  steps: stepsSchema.nullish(),
  durationS: z.number().positive("The duration must be above 0").max(36_000, "The duration is too long").nullish(),
  distanceM: z.number().positive("The distance must be above 0").max(500_000, "The distance is too long").nullish(),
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

// What a spec would be saved as, shown while the workout is still being edited.
export const workoutPreviewBody = z.object({ spec: specSchema, planId: z.number().int().positive().optional() });
export type WorkoutPreview = { steps: WorkoutStep[]; durationS: number; text: string };

// --- Plan builder (wizard) answers ---------------------------------------------------------------

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

// What an emptied number field gives (NaN), as the builder says it.
const NUMBER = { error: "Enter a number" };
// Sessions a week, as the builder types them.
const perWeek = (min: number, max: number) =>
  z
    .number(NUMBER)
    .int()
    .min(min, min === 0 ? "Use 0 or more" : `At least ${min} a week`)
    .max(max, `At most ${max} a week`);

export const fixedSession = z.object({
  day: z.number().int().min(0).max(6), // 0 = Monday
  sport: z.enum(SPORTS),
  kind: z.string().trim().min(1).max(20),
  title: z.string().trim().min(1, "Name the session").max(60, "Use at most 60 characters"),
  minutes: z.number(NUMBER).int().min(10, "At least 10 minutes").max(300, "At most 300 minutes"),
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
  availability: z.array(z.number(NUMBER).int().min(0, "Use 0 or more").max(600, "At most 600 minutes")).length(7),
  longDay: z.number().int().min(0).max(6),
  // Other sports to keep in the plan, with how many sessions a week.
  support: z.array(z.object({ sport: z.enum(SPORTS), sessionsPerWeek: perWeek(1, 7) })).max(5),
  strength: perWeek(0, 3),
  mobility: perWeek(0, 5),
  fixed: z.array(fixedSession).max(10), // commitments the plan works around, e.g. padel
  constraints: z.string().trim().max(400).default(""),
  preferences: planPreferences.optional(),
  // A season: the goals of the year, in any order. Without it the plan works toward its one goal.
  goalIds: z.array(z.number().int()).max(8, "Choose at most 8 races").optional(),
  // The training model (plan-params.ts) and single values changed by hand or by the AI reviewer.
  model: z.enum([...MODELS, "auto"]).optional(),
  params: paramsPatch.optional(),
});

export type FixedSession = z.infer<typeof fixedSession>;
export type PlanInputs = z.infer<typeof planInputs>;

// Bodies of the plan routes that were written inline in the handlers.
export const planCreate = planInput.and(z.object({ activate: z.boolean().optional() }));
export const planGenerate = z.object({
  mode: z.enum(["template", "ai"]),
  weeks: z
    .array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
    .max(60)
    .optional(),
});
export const reviewStart = z.object({ weekStart: z.string().regex(DATE_RE) });
export const seasonInput = z.object({ goalIds: z.array(z.number().int()).min(1).max(8) });

// What the API returns for each row, written out so a client does not need the database types.
// A field added to a table must be added here by hand.
export type Goal = {
  id: number;
  name: string;
  sport: string; // a Sport, or "multisport"
  eventDate: string;
  distanceM: number | null;
  elevGainM: number | null;
  targetTimeS: number | null;
  priority: "A" | "B" | "C";
  notes: string | null;
  resultActivityId: number | null;
  referenceActivityId: number | null;
  dateStatus: "confirmed" | "tentative";
  createdAt: number;
  updatedAt: number;
};

export type Plan = {
  id: number;
  goalId: number | null;
  name: string;
  startDate: string;
  endDate: string;
  status: "draft" | "active" | "archived";
  source: "manual" | "template" | "ai";
  inputs: unknown;
  skeleton: unknown;
  rationale: string | null;
  generation: unknown;
  revision: number;
  createdAt: number;
  updatedAt: number;
};

export type PlannedWorkout = {
  id: number;
  planId: number;
  date: string;
  slot: number;
  sport: Sport;
  kind: string;
  title: string;
  description: string | null;
  spec: WorkoutSpec | null;
  steps: WorkoutStep[] | null;
  durationS: number | null;
  distanceM: number | null;
  intensity: "low" | "moderate" | "high";
  fixed: boolean;
  source: "manual" | "template" | "ai";
  edited: boolean;
  activityId: number | null;
  excludedActivityIds: number[];
  rationale: WorkoutRationale | null;
  status: "planned" | "skipped";
  createdAt: number;
  updatedAt: number;
};

export type Proposal = {
  id: number;
  planId: number;
  origin: "chat" | "review";
  threadId: string | null;
  weekStart: string | null;
  baseRevision: number;
  summary: string;
  changes: ProposalOp[];
  status: "pending" | "applied" | "dismissed";
  createdAt: number;
  resolvedAt: number | null;
};

export type ProposalView = Proposal & { lines: string[] };

export type ApplyResult = { applied: number; skipped: { change: string; reason: string }[] };

// A plan as the server reports it: `generating` is judged there, so the browser needs no clock.
export type PlanState = Plan & { generating: boolean };

export type PlanningOverview = { active: PlanState | null; plans: PlanState[]; goals: Goal[] };

export type WeekActivity = {
  id: number;
  name: string | null;
  typeKey: string;
  sport: Sport;
  date: string;
  seconds: number | null;
  distanceM: number | null;
  trainingLoad: number | null;
  intensity: Intensity | null;
  // Set when the activity counts toward another week, linked by hand to a workout there.
  countsToward?: string;
};

export type WeekWorkout = PlannedWorkout & {
  state: WorkoutState;
  estLoad: number | null;
  // Done by an activity of another sport.
  substitute: boolean;
  execution: Execution | null;
  match: (Omit<Match, "plannedId"> & { activity: WeekActivity }) | null;
};

export type PlanWeek = {
  weekStart: string;
  weekEnd: string;
  days: { date: string; workouts: WeekWorkout[]; unplanned: WeekActivity[] }[];
  // The whole week, and only the workouts due so far.
  summary: TallyWithRates;
  due: TallyWithRates;
};

export type PlanProjection = {
  days: ProjectedDay[];
  until: string;
  raceDay: ProjectedDay | null;
  lastPlanned: string | null;
};
