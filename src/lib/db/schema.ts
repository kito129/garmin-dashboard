import { sql } from "drizzle-orm";
import { blob, index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { ActivitySummary } from "../garmin/types";
import type { WorkoutRationale } from "../training/rationale";

// Typed columns exist for what the UI filters, sorts and compares on; `raw` keeps the full
// Garmin summary (about 90 populated fields) so widgets can read anything else.
export const activities = sqliteTable(
  "activities",
  {
    id: integer("id").primaryKey(), // Garmin activityId
    name: text("name"),
    typeKey: text("type_key").notNull(),
    sport: text("sport").notNull(),
    eventType: text("event_type"),
    startLocal: text("start_local").notNull(), // 'YYYY-MM-DD HH:mm:ss', as Garmin returns it
    startUtc: integer("start_utc").notNull(), // epoch ms
    distanceM: real("distance_m"),
    durationS: real("duration_s"),
    movingS: real("moving_s"),
    elapsedS: real("elapsed_s"),
    elevGainM: real("elev_gain_m"),
    elevLossM: real("elev_loss_m"),
    avgSpeedMps: real("avg_speed_mps"),
    maxSpeedMps: real("max_speed_mps"),
    avgHr: real("avg_hr"),
    maxHr: real("max_hr"),
    calories: real("calories"),
    avgPowerW: real("avg_power_w"),
    normPowerW: real("norm_power_w"),
    avgCadence: real("avg_cadence"), // steps/min for running, rpm for cycling
    aerobicTe: real("aerobic_te"),
    anaerobicTe: real("anaerobic_te"),
    trainingLoad: real("training_load"),
    startLat: real("start_lat"),
    startLon: real("start_lon"),
    locationName: text("location_name"),
    favorite: integer("favorite", { mode: "boolean" }).notNull().default(false),
    raw: text("raw", { mode: "json" }).$type<ActivitySummary>().notNull(),
    // pending: FIT not downloaded yet; done; missing: Garmin has no file (manual entry); error: retry later
    fitStatus: text("fit_status", { enum: ["pending", "done", "missing", "error"] })
      .notNull()
      .default("pending"),
    fitError: text("fit_error"),
    syncedAt: integer("synced_at").notNull(), // epoch ms
  },
  (t) => [index("activities_start_idx").on(t.startUtc), index("activities_sport_idx").on(t.sport, t.startUtc)],
);

// Everything parsed out of the FIT file. Streams are column-oriented arrays, gzipped as JSON.
export const activityFit = sqliteTable("activity_fit", {
  activityId: integer("activity_id")
    .primaryKey()
    .references(() => activities.id, { onDelete: "cascade" }),
  streams: blob("streams", { mode: "buffer" }),
  laps: text("laps", { mode: "json" }),
  session: text("session", { mode: "json" }),
  timeInZone: text("time_in_zone", { mode: "json" }),
  lengths: text("lengths", { mode: "json" }), // pool swims
  parsedAt: integer("parsed_at").notNull(),
});

// Your own annotations. They live only in this database (Garmin is read-only) and are kept when
// the activity is re-synced, because sync upserts activities instead of deleting them.
export const activityNotes = sqliteTable("activity_notes", {
  activityId: integer("activity_id")
    .primaryKey()
    .references(() => activities.id, { onDelete: "cascade" }),
  text: text("text").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export type PadelSet = { us: number; them: number; superTiebreak?: boolean };

export const padelMatches = sqliteTable("padel_matches", {
  activityId: integer("activity_id")
    .primaryKey()
    .references(() => activities.id, { onDelete: "cascade" }),
  sets: text("sets", { mode: "json" }).$type<PadelSet[]>().notNull(),
  partner: text("partner"),
  opponents: text("opponents"),
  updatedAt: integer("updated_at").notNull(),
});

// One row per day and kind of health data (daily summary, sleep, HRV, weight), as Garmin returns
// it. Charts read the fields they need with json_extract, so new metrics need no migration.
export const healthDays = sqliteTable(
  "health_days",
  {
    kind: text("kind", { enum: ["summary", "sleep", "hrv", "weight"] }).notNull(),
    date: text("date").notNull(), // YYYY-MM-DD, the user's calendar day
    raw: text("raw", { mode: "json" }).notNull(),
    syncedAt: integer("synced_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.kind, t.date] })],
);

// Texts written by the AI coach (activity feedback, weekly reviews), kept until regenerated.
// inputHash fingerprints what the model was given, so the UI can flag feedback that is out of
// date after, say, a note was edited.
export const aiInsights = sqliteTable(
  "ai_insights",
  {
    scope: text("scope", { enum: ["activity", "week", "plan"] }).notNull(),
    ref: text("ref").notNull(), // activity id, or "plan:<id>:<weekStart>"
    content: text("content").notNull(),
    model: text("model").notNull(),
    promptVersion: integer("prompt_version").notNull(),
    inputHash: text("input_hash").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.scope, t.ref] })],
);

export type CoachThreadContext = { activityId?: number };

// Conversations with the AI coach. Messages are stored whole, in the AI SDK's UI message format,
// so a thread reopens exactly as it was shown.
export const coachThreads = sqliteTable(
  "coach_threads",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    context: text("context", { mode: "json" }).$type<CoachThreadContext>().notNull(),
    messages: text("messages", { mode: "json" }).$type<unknown[]>().notNull(),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [index("coach_threads_updated_idx").on(t.updatedAt)],
);

// --- Training plans ---------------------------------------------------------------------------
// Goals are events you train for; a plan is a calendar of planned workouts, written by hand,
// from a template or with the AI coach. Planned workouts are matched to synced activities when
// they are read, so nothing here changes when Garmin data arrives.

export const trainingGoals = sqliteTable(
  "training_goals",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    sport: text("sport").notNull(), // a Sport, or "multisport"
    eventDate: text("event_date").notNull(), // YYYY-MM-DD
    distanceM: real("distance_m"),
    elevGainM: real("elev_gain_m"),
    targetTimeS: real("target_time_s"),
    priority: text("priority", { enum: ["A", "B", "C"] })
      .notNull()
      .default("A"),
    notes: text("notes"),
    resultActivityId: integer("result_activity_id").references(() => activities.id, { onDelete: "set null" }),
    // The earlier edition (or best similar race) this goal is measured against.
    referenceActivityId: integer("reference_activity_id").references(() => activities.id, { onDelete: "set null" }),
    // "tentative": the race is still to be chosen; the date only places the phases of the season.
    dateStatus: text("date_status", { enum: ["confirmed", "tentative"] })
      .notNull()
      .default("confirmed"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [index("training_goals_date_idx").on(t.eventDate)],
);

export const trainingPlans = sqliteTable(
  "training_plans",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    goalId: integer("goal_id").references(() => trainingGoals.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    startDate: text("start_date").notNull(),
    endDate: text("end_date").notNull(),
    status: text("status", { enum: ["draft", "active", "archived"] })
      .notNull()
      .default("draft"),
    source: text("source", { enum: ["manual", "template", "ai"] })
      .notNull()
      .default("manual"),
    inputs: text("inputs", { mode: "json" }), // the answers given when the plan was generated
    skeleton: text("skeleton", { mode: "json" }), // weeks with phase and targets
    rationale: text("rationale"),
    generation: text("generation", { mode: "json" }), // progress of an AI generation job
    revision: integer("revision").notNull().default(0), // bumped on every change
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  // Only one plan can be active.
  (t) => [
    uniqueIndex("training_plans_one_active")
      .on(t.status)
      .where(sql`status = 'active'`),
  ],
);

export const plannedWorkouts = sqliteTable(
  "planned_workouts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    planId: integer("plan_id")
      .notNull()
      .references(() => trainingPlans.id, { onDelete: "cascade" }),
    date: text("date").notNull(), // YYYY-MM-DD
    slot: integer("slot").notNull().default(0), // order within the day
    sport: text("sport").notNull(), // a Sport
    kind: text("kind").notNull(), // easy, long, intervals, strength, match, …
    title: text("title").notNull(),
    description: text("description"),
    spec: text("spec", { mode: "json" }), // compact structure: reps × work @ zone
    steps: text("steps", { mode: "json" }), // steps as exported to the watch
    durationS: real("duration_s"),
    distanceM: real("distance_m"),
    intensity: text("intensity", { enum: ["low", "moderate", "high"] })
      .notNull()
      .default("low"),
    fixed: integer("fixed", { mode: "boolean" }).notNull().default(false), // a commitment, e.g. a padel match
    source: text("source", { enum: ["manual", "template", "ai"] })
      .notNull()
      .default("manual"),
    edited: integer("edited", { mode: "boolean" }).notNull().default(false), // changed by hand: never regenerated
    activityId: integer("activity_id").references(() => activities.id, { onDelete: "set null" }), // linked by hand
    // Activities unlinked by hand: never matched to this workout again.
    excludedActivityIds: text("excluded_activity_ids", { mode: "json" }).$type<number[]>(),
    // Why the session is there and the numbers it was decided from (training/rationale.ts).
    rationale: text("rationale", { mode: "json" }).$type<WorkoutRationale>(),
    status: text("status", { enum: ["planned", "skipped"] })
      .notNull()
      .default("planned"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [index("planned_workouts_plan_date_idx").on(t.planId, t.date)],
);

// Changes the coach suggests (in the chat or the weekly review). They only take effect when you
// apply them.
export const planProposals = sqliteTable("plan_proposals", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  planId: integer("plan_id")
    .notNull()
    .references(() => trainingPlans.id, { onDelete: "cascade" }),
  origin: text("origin", { enum: ["chat", "review"] }).notNull(),
  threadId: text("thread_id"),
  weekStart: text("week_start"),
  baseRevision: integer("base_revision").notNull(),
  summary: text("summary").notNull(),
  changes: text("changes", { mode: "json" }).notNull(),
  status: text("status", { enum: ["pending", "applied", "dismissed"] })
    .notNull()
    .default("pending"),
  createdAt: integer("created_at").notNull(),
  resolvedAt: integer("resolved_at"),
});

// An injury being recovered from. While it is "active" or "returning", plans hold the load back
// (see training/injury-risk.ts); "resolved" keeps the history.
export const injuries = sqliteTable("injuries", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  area: text("area").notNull(), // e.g. knee
  side: text("side", { enum: ["left", "right", "both"] }),
  kind: text("kind").notNull(), // e.g. iliotibial band syndrome
  startDate: text("start_date").notNull(), // YYYY-MM-DD
  endDate: text("end_date"),
  status: text("status", { enum: ["active", "returning", "resolved"] })
    .notNull()
    .default("active"),
  notes: text("notes"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

// Pain on a 0-10 scale: during the activity and the morning after.
export const painLogs = sqliteTable(
  "pain_logs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    injuryId: integer("injury_id")
      .notNull()
      .references(() => injuries.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    during: integer("during"),
    nextMorning: integer("next_morning"),
    activityId: integer("activity_id").references(() => activities.id, { onDelete: "set null" }),
    note: text("note"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("pain_logs_injury_date_idx").on(t.injuryId, t.date)],
);

export const syncState = sqliteTable("sync_state", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value", { mode: "json" }).notNull(),
});

export type ActivityRow = typeof activities.$inferSelect;
export type AiInsight = typeof aiInsights.$inferSelect;
export type CoachThread = typeof coachThreads.$inferSelect;
export type TrainingGoalRow = typeof trainingGoals.$inferSelect;
export type TrainingPlanRow = typeof trainingPlans.$inferSelect;
export type PlannedWorkoutRow = typeof plannedWorkouts.$inferSelect;
export type PlanProposalRow = typeof planProposals.$inferSelect;
export type InjuryRow = typeof injuries.$inferSelect;
export type PainLogRow = typeof painLogs.$inferSelect;
export type NewActivityRow = typeof activities.$inferInsert;
