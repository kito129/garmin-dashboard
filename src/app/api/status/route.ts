import fs from "node:fs";
import path from "node:path";
import { count, max, min } from "drizzle-orm";
import { authEnabled } from "@/lib/auth";
import { dataDir, getDb } from "@/lib/db";
import { healthDays } from "@/lib/db/schema";
import { GarminApiError, garmin, getTokenInfo, unwrap } from "@/lib/garmin/client";
import { getSyncStatus } from "@/lib/sync/run";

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

async function garminStatus() {
  if (!process.env.GARMIN_API_KEY && !process.env.API_KEY) return { configured: false as const };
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

export async function GET() {
  const db = getDb();
  const dir = dataDir();
  const dbFile = path.join(/*turbopackIgnore: true*/ dir, "garmin.db");
  const health = db
    .select({ kind: healthDays.kind, days: count(), from: min(healthDays.date), to: max(healthDays.date) })
    .from(healthDays)
    .groupBy(healthDays.kind)
    .all();

  return Response.json({
    garmin: await garminStatus(),
    sync: getSyncStatus(db),
    syncIntervalMinutes: Number(process.env.SYNC_INTERVAL_MINUTES ?? 30),
    authEnabled: authEnabled(),
    health,
    storage: {
      dataDir: dir,
      dbBytes: fs.existsSync(/*turbopackIgnore: true*/ dbFile) ? fs.statSync(/*turbopackIgnore: true*/ dbFile).size : 0,
      fit: folderSize(path.join(/*turbopackIgnore: true*/ dir, "fit")),
    },
  });
}
