import { randomUUID } from "node:crypto";
import { count, desc } from "drizzle-orm";
import { getDb, type Db } from "../db";
import { activities } from "../db/schema";
import { acquireLease, readLease, releaseLease } from "../jobs/lease";
import { syncActivities, type ActivitySyncResult } from "./activities";
import { syncPendingFits, type FitSyncResult } from "./fit";
import { syncHealth, type HealthSyncResult } from "./health";
import { markAllFitsPending } from "../queries/activities";
import { getState, setState } from "../queries/sync-state";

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

const readLock = (db: Db) => readLease<{ report: SyncReport }>(db, LOCK_KEY);
const acquireLock = (db: Db, owner: string, report: SyncReport) =>
  acquireLease(db, LOCK_KEY, owner, { report }, LEASE_MS);
const releaseLock = (db: Db, owner: string) => releaseLease(db, LOCK_KEY, owner);

export type SyncOptions = {
  full?: boolean;
  reparse?: boolean;
  fitLimit?: number;
  onFitProgress?: (done: number, total: number, id: number, status: string) => void;
};

// Takes the sync lock without waiting. Returns null when another owner (the server or the CLI) holds it.
export function claimSync(db: Db, options: SyncOptions): { owner: string; report: SyncReport } | null {
  const report: SyncReport = { full: Boolean(options.full), startedAt: Date.now() };
  const owner = randomUUID();
  return acquireLock(db, owner, report) ? { owner, report } : null;
}

// Runs the sync steps under a lock taken by claimSync, then records the result and releases the lock.
export async function runLocked(db: Db, owner: string, report: SyncReport, options: SyncOptions): Promise<SyncReport> {
  // Renewing the lease also publishes progress to every context reading the status.
  const heartbeat = () => acquireLock(db, owner, report);
  try {
    report.activities = await syncActivities(db, { full: report.full });
    heartbeat();
    // Health before FIT files: it is a handful of requests, FIT downloads can take minutes.
    report.health = await syncHealth(db, { full: report.full });
    heartbeat();
    if (options.reparse) markAllFitsPending(db);
    report.fits = await syncPendingFits(db, {
      limit: options.fitLimit,
      onProgress: (done, total, id, status) => {
        report.progress = { done, total };
        heartbeat();
        options.onFitProgress?.(done, total, id, status);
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
  return report;
}

// For the CLI: runs a sync to the end, or returns null if another one holds the lock.
export async function syncNow(options: SyncOptions, db: Db = getDb()): Promise<SyncReport | null> {
  const claim = claimSync(db, options);
  return claim ? runLocked(db, claim.owner, claim.report, options) : null;
}

// For the server: starts a sync in the background. Automatic AI feedback on new activities runs
// afterwards, once the lock is released, so it never holds up a sync.
export function startSync(options: SyncOptions = {}): { started: boolean; report: SyncReport } {
  const db = getDb();
  const claim = claimSync(db, options);
  if (!claim) {
    const report: SyncReport = { full: Boolean(options.full), startedAt: Date.now() };
    return { started: false, report: readLock(db)?.report ?? report };
  }
  void runLocked(db, claim.owner, claim.report, options)
    .then((report) => {
      if (!report.error)
        void import("../ai/auto-feedback")
          .then((m) => m.afterSync(db))
          .catch((e) => console.warn("[ai] automatic feedback failed:", e));
    })
    .catch((e) => console.error("[sync] background run failed:", e));
  return { started: true, report: claim.report };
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
