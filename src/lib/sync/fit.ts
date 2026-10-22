import fs from "node:fs/promises";
import path from "node:path";
import { desc, eq, inArray } from "drizzle-orm";
import { GarminApiError, downloadActivityFile } from "../garmin/client";
import { dataDir, type Db } from "../db";
import { activities, activityFit } from "../db/schema";
import { NoFitFileError, encodeStreams, extractFit, parseFit } from "../fit/parse";

export type FitStatus = "done" | "missing" | "error";
type Download = (activityId: number) => Promise<Uint8Array>;
type FitOptions = { download?: Download; fitDir?: string; force?: boolean };

const fitDirOf = (options: FitOptions) => options.fitDir ?? path.join(/*turbopackIgnore: true*/ dataDir(), "fit");

// The raw .fit is kept on disk so a better parser can re-read history without re-downloading.
async function loadFit(activityId: number, options: FitOptions): Promise<Uint8Array | null> {
  const file = path.join(/*turbopackIgnore: true*/ fitDirOf(options), `${activityId}.fit`);
  if (!options.force) {
    const cached = await fs.readFile(file).catch(() => null);
    if (cached) return new Uint8Array(cached);
  }
  const archive = await (options.download ?? downloadActivityFile)(activityId);
  if (!archive.length) return null;
  const fit = extractFit(archive);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, fit);
  return fit;
}

function setStatus(db: Db, activityId: number, fitStatus: FitStatus, fitError: string | null = null) {
  db.update(activities).set({ fitStatus, fitError }).where(eq(activities.id, activityId)).run();
}

export async function syncFit(db: Db, activityId: number, options: FitOptions = {}): Promise<FitStatus> {
  let bytes: Uint8Array | null;
  try {
    bytes = await loadFit(activityId, options);
  } catch (error) {
    if (error instanceof NoFitFileError) {
      setStatus(db, activityId, "missing", error.message);
      return "missing";
    }
    if (error instanceof GarminApiError && error.status === 404) bytes = null;
    else {
      setStatus(db, activityId, "error", String(error));
      return "error";
    }
  }
  if (!bytes) {
    setStatus(db, activityId, "missing");
    return "missing";
  }

  try {
    const parsed = parseFit(bytes);
    const values = {
      streams: encodeStreams(parsed.streams),
      laps: parsed.laps,
      session: parsed.session,
      timeInZone: parsed.timeInZone,
      lengths: parsed.lengths,
      parsedAt: Date.now(),
    };
    db.transaction((tx) => {
      tx.insert(activityFit)
        .values({ activityId, ...values })
        .onConflictDoUpdate({ target: activityFit.activityId, set: values })
        .run();
      tx.update(activities).set({ fitStatus: "done", fitError: null }).where(eq(activities.id, activityId)).run();
    });
    return "done";
  } catch (error) {
    setStatus(db, activityId, "error", `parse: ${String(error)}`);
    return "error";
  }
}

export type FitSyncResult = Record<FitStatus, number>;

export async function syncPendingFits(
  db: Db,
  options: FitOptions & {
    limit?: number;
    onProgress?: (done: number, total: number, activityId: number, status: FitStatus) => void;
  } = {},
): Promise<FitSyncResult> {
  const queue = db
    .select({ id: activities.id })
    .from(activities)
    .where(inArray(activities.fitStatus, ["pending", "error"]))
    .orderBy(desc(activities.startUtc))
    .limit(options.limit ?? -1)
    .all();

  const result: FitSyncResult = { done: 0, missing: 0, error: 0 };
  for (const [i, { id }] of queue.entries()) {
    const status = await syncFit(db, id, options);
    result[status]++;
    options.onProgress?.(i + 1, queue.length, id, status);
  }
  return result;
}
