import { randomUUID } from "node:crypto";
import { count, desc, eq } from "drizzle-orm";
import { getDb, type Db } from "../db";
import { activities, syncState } from "../db/schema";
import { syncActivities, type ActivitySyncResult } from "./activities";
import { syncPendingFits, type FitSyncResult } from "./fit";
import { syncHealth, type HealthSyncResult } from "./health";
import { getState, setState } from "./state";

export type SyncReport = {
  full: boolean;
  startedAt: number;
  finishedAt?: number;
  activities?: ActivitySyncResult;
  health?: HealthSyncResult;
  fits?: FitSyncResult;
  progress?: { done: number; total: number };
  error?: string;
};

export type SyncStatus = {
  running: boolean;
  current: SyncReport | null;
  last: SyncReport | null;
  counts: { activities: number; fit: Record<string, number> };
  latestActivity: string | null;
};

const LAST_SYNC_KEY = "last_sync";
// The lock lives in the database, not in memory: the server can run more than one JS context
// (and the CLI is another process), and they must never sync at the same time.
const LOCK_KEY = "sync_lock";
const LEASE_MS = 10 * 60_000;

type Lock = { owner: string; until: number; report: SyncReport };

function readLock(db: Db): Lock | null {
  const raw = getState(db, LOCK_KEY);
  if (!raw) return null;
  const lock = JSON.parse(raw) as Lock;
  return lock.until > Date.now() ? lock : null;
}

// BEGIN IMMEDIATE makes check-and-take atomic across processes sharing the SQLite file.
function acquireLock(db: Db, owner: string, report: SyncReport): boolean {
  return db.transaction(
    (tx) => {
      const raw = tx.select().from(syncState).where(eq(syncState.key, LOCK_KEY)).get()?.value;
      const current = raw ? (JSON.parse(raw) as Lock) : null;
      if (current && current.until > Date.now() && current.owner !== owner) return false;
      const value = JSON.stringify({ owner, until: Date.now() + LEASE_MS, report } satisfies Lock);
      tx.insert(syncState).values({ key: LOCK_KEY, value }).onConflictDoUpdate({ target: syncState.key, set: { value } }).run();
      return true;
    },
    { behavior: "immediate" },
  );
}

function releaseLock(db: Db, owner: string) {
  if (readLock(db)?.owner === owner) db.delete(syncState).where(eq(syncState.key, LOCK_KEY)).run();
}

async function run(db: Db, owner: string, report: SyncReport) {
  // Renewing the lease also publishes progress to every context reading the status.
  const heartbeat = () => acquireLock(db, owner, report);
  try {
    report.activities = await syncActivities(db, { full: report.full });
    heartbeat();
    // Health before FIT files: it is a handful of requests, FIT downloads can take minutes.
    report.health = await syncHealth(db, { full: report.full });
    heartbeat();
    report.fits = await syncPendingFits(db, {
      onProgress: (done, total) => {
        report.progress = { done, total };
        heartbeat();
      },
    });
    console.log(
      `[sync] done: ${report.activities.created} new activities, ${report.fits.done} FIT files` +
        (report.fits.error ? `, ${report.fits.error} FIT errors` : ""),
    );
  } catch (error) {
    report.error = error instanceof Error ? error.message : String(error);
    console.error("[sync] failed:", error);
  } finally {
    report.finishedAt = Date.now();
    setState(db, LAST_SYNC_KEY, JSON.stringify(report));
    releaseLock(db, owner);
  }
}

export function startSync(options: { full?: boolean } = {}): { started: boolean; report: SyncReport } {
  const db = getDb();
  const report: SyncReport = { full: Boolean(options.full), startedAt: Date.now() };
  const owner = randomUUID();
  if (!acquireLock(db, owner, report)) return { started: false, report: readLock(db)?.report ?? report };
  void run(db, owner, report);
  return { started: true, report };
}

export function getSyncStatus(db: Db = getDb()): SyncStatus {
  const last = getState(db, LAST_SYNC_KEY);
  const lock = readLock(db);
  const fitRows = db
    .select({ status: activities.fitStatus, n: count() })
    .from(activities)
    .groupBy(activities.fitStatus)
    .all();
  const fit = Object.fromEntries(fitRows.map((row) => [row.status, row.n]));
  const latest = db
    .select({ startLocal: activities.startLocal })
    .from(activities)
    .orderBy(desc(activities.startUtc))
    .limit(1)
    .get();

  return {
    running: Boolean(lock),
    current: lock?.report ?? null,
    last: last ? (JSON.parse(last) as SyncReport) : null,
    counts: { activities: fitRows.reduce((sum, row) => sum + row.n, 0), fit },
    latestActivity: latest?.startLocal ?? null,
  };
}
