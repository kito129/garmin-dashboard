import { eq } from "drizzle-orm";
import type { Db } from "../db";
import { syncState } from "../db/schema";

export function getState(db: Db, key: string): string | null {
  return db.select().from(syncState).where(eq(syncState.key, key)).get()?.value ?? null;
}

export function setState(db: Db, key: string, value: string) {
  db.insert(syncState).values({ key, value }).onConflictDoUpdate({ target: syncState.key, set: { value } }).run();
}
