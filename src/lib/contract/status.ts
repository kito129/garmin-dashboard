// Plain shapes of GET /api/status. They repeat the sync report instead of importing it, so the
// contract stays free of lib/sync and lib/garmin.
type Counts = Record<string, number>;

export type SyncReportBody = {
  full: boolean;
  startedAt: number;
  finishedAt?: number;
  activities?: { fetched: number; created: number; skipped: number; since: string | null };
  health?: Counts;
  fits?: Counts;
  progress?: { done: number; total: number };
  error?: string;
};

export type HrZonesBody = {
  sport?: string;
  trainingMethod?: string;
  restingHeartRateUsed?: number;
  maxHeartRateUsed?: number;
  lactateThresholdHeartRateUsed?: number;
  zone1Floor?: number;
  zone2Floor?: number;
  zone3Floor?: number;
  zone4Floor?: number;
  zone5Floor?: number;
};

export type StatusBody = {
  garmin:
    | { configured: false }
    | { configured: true; ok: true; tokenExpiresAt: string; scopes: string[]; hrZones: HrZonesBody[] }
    | { configured: true; ok: false; status: number | null; error: string };
  sync: {
    running: boolean;
    current: SyncReportBody | null;
    last: SyncReportBody | null;
    counts: { activities: number; fit: Counts };
    latestActivity: string | null;
  };
  syncIntervalMinutes: number;
  authEnabled: boolean;
  health: { kind: string; days: number; from: string | null; to: string | null }[];
  storage: { dataDir: string; dbBytes: number; fit: { files: number; bytes: number } };
};
