import { count, desc } from "drizzle-orm";
import { getDb, type Db } from "../db";
import { activities } from "../db/schema";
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

// One sync at a time per server process; the scheduler and the UI share this.
const globalState = globalThis as typeof globalThis & { __garminSync?: SyncReport };

async function run(db: Db, report: SyncReport) {
  try {
    report.activities = await syncActivities(db, { full: report.full });
    // Health before FIT files: it is a handful of requests, FIT downloads can take minutes.
    report.health = await syncHealth(db, { full: report.full });
    report.fits = await syncPendingFits(db, {
      onProgress: (done, total) => (report.progress = { done, total }),
    });
  } catch (error) {
    report.error = error instanceof Error ? error.message : String(error);
  } finally {
    report.finishedAt = Date.now();
    setState(db, LAST_SYNC_KEY, JSON.stringify(report));
    globalState.__garminSync = undefined;
  }
}

export function startSync(options: { full?: boolean } = {}): { started: boolean; report: SyncReport } {
  if (globalState.__garminSync) return { started: false, report: globalState.__garminSync };
  const report: SyncReport = { full: Boolean(options.full), startedAt: Date.now() };
  globalState.__garminSync = report;
  void run(getDb(), report);
  return { started: true, report };
}

export function getSyncStatus(db: Db = getDb()): SyncStatus {
  const last = getState(db, LAST_SYNC_KEY);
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
    running: Boolean(globalState.__garminSync),
    current: globalState.__garminSync ?? null,
    last: last ? (JSON.parse(last) as SyncReport) : null,
    counts: { activities: fitRows.reduce((sum, row) => sum + row.n, 0), fit },
    latestActivity: latest?.startLocal ?? null,
  };
}
