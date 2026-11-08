import { generateText } from "ai";
import { and, desc, eq, gte, notExists } from "drizzle-orm";
import { addDays, todayLocal } from "../dates";
import { getDb, type Db } from "../db";
import { activities, aiInsights } from "../db/schema";
import { startAiJob } from "../jobs/ai-job";
import { listActivities } from "../queries/activities";
import { getActivityDetail } from "../queries/activity-detail";
import { saveInsight } from "../queries/insights";
import { aiConfig } from "./config";
import { activityFeedbackInput } from "./feedback";
import { ACTIVITY_FEEDBACK_VERSION, activityFeedbackInstructions } from "./prompts/activity-feedback";
import { prepareModel } from "./provider";

// After a sync, when enabled in Settings: feedback for new activities of the last three days, at
// most five per run. If the coach is busy it simply skips; the next sync picks them up again.

const DAYS = 3;
const MAX_PER_RUN = 5;
const CALL_TIMEOUT_MS = 240_000;

export function activitiesWithoutFeedback(db: Db = getDb(), today = todayLocal()): number[] {
  return db
    .select({ id: activities.id })
    .from(activities)
    .where(
      and(
        gte(activities.startLocal, addDays(today, -DAYS)),
        notExists(
          db
            .select()
            .from(aiInsights)
            .where(and(eq(aiInsights.scope, "activity"), eq(aiInsights.ref, activities.id))),
        ),
      ),
    )
    .orderBy(desc(activities.startUtc))
    .limit(MAX_PER_RUN)
    .all()
    .map((r) => r.id);
}

export async function afterSync(db: Db = getDb()) {
  const cfg = aiConfig(db);
  if (!cfg.autoFeedback) return;
  const ids = activitiesWithoutFeedback(db);
  if (!ids.length) return;
  const prepared = await prepareModel({}, cfg).catch((e) => {
    console.warn("[ai] automatic feedback skipped:", e instanceof Error ? e.message : e);
    return null;
  });
  if (!prepared) return;
  startAiJob(
    {
      kind: "feedback",
      ref: "auto-feedback",
      label: `Writing feedback on ${ids.length} new ${ids.length === 1 ? "activity" : "activities"}`,
    },
    async (job) => {
      const all = listActivities(db);
      let done = 0;
      for (const id of ids) {
        if (job.signal.aborted) break;
        const detail = getActivityDetail(id, db);
        if (!detail) continue;
        const { context, inputHash } = activityFeedbackInput(detail, { all, db, language: cfg.language });
        const result = await generateText({
          model: prepared.model,
          instructions: activityFeedbackInstructions(cfg.language),
          prompt: JSON.stringify(context),
          temperature: 0.4,
          abortSignal: AbortSignal.any([job.signal, AbortSignal.timeout(CALL_TIMEOUT_MS)]),
        });
        if (result.text.trim()) {
          saveInsight(
            {
              scope: "activity",
              ref: String(id),
              content: result.text.trim(),
              model: prepared.name,
              promptVersion: ACTIVITY_FEEDBACK_VERSION,
              inputHash,
            },
            db,
          );
        }
        job.progress(++done, ids.length);
      }
    },
    db,
  );
}
