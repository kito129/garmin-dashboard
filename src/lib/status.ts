import fs from "node:fs";
import path from "node:path";
import { authEnabled } from "./auth";
import type { StatusBody } from "./contract/status";
import { dataDir, getDb, type Db } from "./db";
import { getEnv } from "./env";
import { GarminApiError, garmin, getTokenInfo, unwrap } from "./garmin/client";
import { healthCoverage } from "./queries/health";
import { getSyncStatus } from "./sync/run";
import { schedulerState } from "./sync/scheduler";

function folderSize(dir: string): { files: number; bytes: number } {
  try {
    const names = fs.readdirSync(/*turbopackIgnore: true*/ dir);
    return names.reduce(
      (acc, name) => ({
        files: acc.files + 1,
        bytes: acc.bytes + fs.statSync(path.join(/*turbopackIgnore: true*/ dir, name)).size,
      }),
      { files: 0, bytes: 0 },
    );
  } catch {
    return { files: 0, bytes: 0 };
  }
}

async function garminStatus(): Promise<StatusBody["garmin"]> {
  if (!getEnv().garminApiKey) return { configured: false as const };
  try {
    const token = await getTokenInfo();
    const zones = await unwrap(garmin().GET("/biometric-service/heartRateZones/v2")).catch(() => []);
    return {
      configured: true as const,
      ok: true as const,
      tokenExpiresAt: token.expiresAt.toISOString(),
      scopes: token.scopes,
      hrZones: zones,
    };
  } catch (error) {
    return {
      configured: true as const,
      ok: false as const,
      status: error instanceof GarminApiError ? error.status : null,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function appStatus(db: Db = getDb()): Promise<StatusBody> {
  const dir = dataDir();
  const dbFile = path.join(/*turbopackIgnore: true*/ dir, "garmin.db");
  const health = healthCoverage(db);

  return {
    garmin: await garminStatus(),
    sync: getSyncStatus(db),
    syncIntervalMinutes: getEnv().syncIntervalMinutes,
    scheduler: schedulerState(getEnv()),
    authEnabled: authEnabled(),
    health,
    storage: {
      dataDir: dir,
      dbBytes: fs.existsSync(/*turbopackIgnore: true*/ dbFile) ? fs.statSync(/*turbopackIgnore: true*/ dbFile).size : 0,
      fit: folderSize(path.join(/*turbopackIgnore: true*/ dir, "fit")),
    },
  };
}
