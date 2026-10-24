import { blob, index, integer, primaryKey, real, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { ActivitySummary } from "../garmin/types";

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
export type NewActivityRow = typeof activities.$inferInsert;
