import { eq } from "drizzle-orm";
import { getDb, type Db } from "../db";
import { settings } from "../db/schema";

export function getSetting<T>(key: string, db: Db = getDb()): T | null {
  return (db.select().from(settings).where(eq(settings.key, key)).get()?.value as T | undefined) ?? null;
}

export function setSetting(key: string, value: unknown, db: Db = getDb()) {
  db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } }).run();
}

export function deleteSetting(key: string, db: Db = getDb()) {
  db.delete(settings).where(eq(settings.key, key)).run();
}
