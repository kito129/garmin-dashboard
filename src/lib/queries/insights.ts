import { and, desc, eq, gte, notExists } from "drizzle-orm";
import { addDays, todayLocal } from "../dates";
import { getDb, type Db } from "../db";
import type { AiInsight } from "../contract/ai";
import { activities, aiInsights } from "../db/schema";

export type InsightScope = AiInsight["scope"];

export function getInsight(scope: InsightScope, ref: string, db: Db = getDb()): AiInsight | null {
  return (
    db
      .select()
      .from(aiInsights)
      .where(and(eq(aiInsights.scope, scope), eq(aiInsights.ref, ref)))
      .get() ?? null
  );
}

export function saveInsight(insight: Omit<AiInsight, "createdAt">, db: Db = getDb()): AiInsight {
  const row = { ...insight, createdAt: Date.now() };
  db.insert(aiInsights)
    .values(row)
    .onConflictDoUpdate({ target: [aiInsights.scope, aiInsights.ref], set: row })
    .run();
  return row;
}

export function deleteInsight(scope: InsightScope, ref: string, db: Db = getDb()) {
  db.delete(aiInsights)
    .where(and(eq(aiInsights.scope, scope), eq(aiInsights.ref, ref)))
    .run();
}

const DAYS = 3;
const MAX_PER_RUN = 5;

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
