import { z } from "zod";

// A missing or unreadable body is a normal sync.
export const syncInput = z.object({ full: z.boolean().optional() }).default({});

export type ActivitySyncResult = { fetched: number; created: number; skipped: number; since: string | null };
// Rows written per health kind (summary, sleep, hrv, weight).
export type HealthSyncResult = Record<string, number>;
// Activities per FIT outcome (done, missing, error).
export type FitSyncResult = Record<string, number>;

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

// GET /api/sync, also the `sync` part of GET /api/status.
export type SyncStatus = {
  running: boolean;
  current: SyncReport | null;
  last: SyncReport | null;
  counts: { activities: number; fit: Record<string, number> };
  latestActivity: string | null;
};
