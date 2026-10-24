import { and, eq } from "drizzle-orm";
import { getDb, type Db } from "../db";
import { type AiInsight, aiInsights } from "../db/schema";

export type InsightScope = AiInsight["scope"];

export function getInsight(scope: InsightScope, ref: string, db: Db = getDb()): AiInsight | null {
  return db.select().from(aiInsights).where(and(eq(aiInsights.scope, scope), eq(aiInsights.ref, ref))).get() ?? null;
}

export function saveInsight(insight: Omit<AiInsight, "createdAt">, db: Db = getDb()): AiInsight {
  const row = { ...insight, createdAt: Date.now() };
  const { scope, ref, ...values } = row;
  db.insert(aiInsights)
    .values(row)
    .onConflictDoUpdate({ target: [aiInsights.scope, aiInsights.ref], set: values })
    .run();
  return { ...row, scope, ref };
}

export function deleteInsight(scope: InsightScope, ref: string, db: Db = getDb()) {
  db.delete(aiInsights).where(and(eq(aiInsights.scope, scope), eq(aiInsights.ref, ref))).run();
}
