import type { SyncStatus } from "./sync";

// The shape of GET /api/status.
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

// Whether background sync runs on this server, and why not.
export type SchedulerStatus = { enabled: true } | { enabled: false; reason: "no-key" | "interval-off" };

export type StatusBody = {
  garmin:
    | { configured: false }
    | { configured: true; ok: true; tokenExpiresAt: string; scopes: string[]; hrZones: HrZonesBody[] }
    | { configured: true; ok: false; status: number | null; error: string };
  sync: SyncStatus;
  syncIntervalMinutes: number;
  scheduler: SchedulerStatus;
  authEnabled: boolean;
  health: { kind: string; days: number; from: string | null; to: string | null }[];
  storage: { dataDir: string; dbBytes: number; fit: { files: number; bytes: number } };
};
