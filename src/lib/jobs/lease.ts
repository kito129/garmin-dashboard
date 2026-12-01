import { eq } from "drizzle-orm";
import type { Db } from "../db";
import { syncState } from "../db/schema";
import { getState } from "../queries/sync-state";

// A lease in the database that only one owner can hold at a time, even across processes sharing
// the SQLite file (the server and the CLI). It expires on its own if its owner dies, so the
// owner renews it while working; the extra fields carry progress for anyone reading it.

export type Lease<T extends object = object> = T & { owner: string; until: number };

export function readLease<T extends object>(db: Db, key: string): Lease<T> | null {
  const raw = getState(db, key);
  if (!raw) return null;
  const lease = JSON.parse(raw) as Lease<T>;
  return lease.until > Date.now() ? lease : null;
}

// Takes (or renews, for its owner) the lease. BEGIN IMMEDIATE makes check-and-take atomic.
export function acquireLease<T extends object>(db: Db, key: string, owner: string, extra: T, ttlMs: number): boolean {
  return db.transaction(
    (tx) => {
      const raw = tx.select().from(syncState).where(eq(syncState.key, key)).get()?.value;
      const current = raw ? (JSON.parse(raw) as Lease) : null;
      if (current && current.until > Date.now() && current.owner !== owner) return false;
      const value = JSON.stringify({ ...extra, owner, until: Date.now() + ttlMs });
      tx.insert(syncState).values({ key, value }).onConflictDoUpdate({ target: syncState.key, set: { value } }).run();
      return true;
    },
    { behavior: "immediate" },
  );
}

export function releaseLease(db: Db, key: string, owner: string) {
  if (readLease(db, key)?.owner === owner) db.delete(syncState).where(eq(syncState.key, key)).run();
}
