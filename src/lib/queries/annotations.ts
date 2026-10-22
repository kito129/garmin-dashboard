import { eq } from "drizzle-orm";
import { getDb, type Db } from "../db";
import { activities, activityNotes, type PadelSet, padelMatches } from "../db/schema";

export const MAX_NOTE_LENGTH = 10_000;
export const MAX_NAME_LENGTH = 120;

export type PadelMatch = { sets: PadelSet[]; partner: string | null; opponents: string | null };

export function activityExists(id: number, db: Db = getDb()): { sport: string } | null {
  return db.select({ sport: activities.sport }).from(activities).where(eq(activities.id, id)).get() ?? null;
}

export function getNote(id: number, db: Db = getDb()): string | null {
  return db.select().from(activityNotes).where(eq(activityNotes.activityId, id)).get()?.text ?? null;
}

// An empty note removes the row, so "has a note" stays meaningful in lists.
export function saveNote(id: number, text: string, db: Db = getDb()) {
  const trimmed = text.trim();
  if (!trimmed) {
    db.delete(activityNotes).where(eq(activityNotes.activityId, id)).run();
    return;
  }
  const values = { text: trimmed, updatedAt: Date.now() };
  db.insert(activityNotes)
    .values({ activityId: id, ...values })
    .onConflictDoUpdate({ target: activityNotes.activityId, set: values })
    .run();
}

export function getPadel(id: number, db: Db = getDb()): PadelMatch | null {
  const row = db.select().from(padelMatches).where(eq(padelMatches.activityId, id)).get();
  return row ? { sets: row.sets, partner: row.partner, opponents: row.opponents } : null;
}

export function savePadel(id: number, match: PadelMatch, db: Db = getDb()) {
  const values = { ...match, updatedAt: Date.now() };
  db.insert(padelMatches)
    .values({ activityId: id, ...values })
    .onConflictDoUpdate({ target: padelMatches.activityId, set: values })
    .run();
}

export function deletePadel(id: number, db: Db = getDb()) {
  db.delete(padelMatches).where(eq(padelMatches.activityId, id)).run();
}
