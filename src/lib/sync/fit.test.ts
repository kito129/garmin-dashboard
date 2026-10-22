import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { zipSync } from "fflate";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDb, type Db } from "../db";
import { activities, activityFit } from "../db/schema";
import { buildFit } from "../fit/fixture";
import { decodeStreams } from "../fit/parse";
import { GarminApiError } from "../garmin/client";
import { syncFit, syncPendingFits } from "./fit";

let db: Db;
let fitDir: string;

function addActivity(id: number, startUtc: number) {
  db.insert(activities)
    .values({ id, typeKey: "running", sport: "running", startLocal: "x", startUtc, raw: {}, syncedAt: 0 })
    .run();
}

const statusOf = (id: number) => db.select().from(activities).where(eq(activities.id, id)).get()!;

beforeEach(() => {
  db = createDb(":memory:");
  fitDir = fs.mkdtempSync(path.join(os.tmpdir(), "fit-test-"));
  addActivity(1, 1000);
});

describe("syncFit", () => {
  it("downloads, keeps the .fit on disk and stores parsed data", async () => {
    const download = vi.fn(async () => zipSync({ "1_ACTIVITY.fit": buildFit("running") }));

    expect(await syncFit(db, 1, { download, fitDir })).toBe("done");

    expect(fs.existsSync(path.join(fitDir, "1.fit"))).toBe(true);
    const fit = db.select().from(activityFit).get()!;
    expect(decodeStreams(fit.streams!).t).toHaveLength(5);
    expect(fit.laps).toHaveLength(1);
    expect(statusOf(1).fitStatus).toBe("done");
  });

  it("re-parses from disk without downloading again", async () => {
    fs.writeFileSync(path.join(fitDir, "1.fit"), buildFit("cycling"));
    const download = vi.fn();

    expect(await syncFit(db, 1, { download, fitDir })).toBe("done");
    expect(download).not.toHaveBeenCalled();
  });

  it("marks imported activities whose archive holds a GPX as missing, with the reason", async () => {
    const download = async () => zipSync({ "1_ACTIVITY.gpx": new Uint8Array([60, 103, 112, 120]) });

    expect(await syncFit(db, 1, { download, fitDir })).toBe("missing");
    expect(statusOf(1).fitError).toContain("1_ACTIVITY.gpx");
  });

  it("marks 404s as missing and other failures as errors", async () => {
    const notFound = async () => {
      throw new GarminApiError("gone", 404);
    };
    expect(await syncFit(db, 1, { download: notFound, fitDir })).toBe("missing");

    const broken = async () => {
      throw new GarminApiError("boom", 500);
    };
    expect(await syncFit(db, 1, { download: broken, fitDir })).toBe("error");
    expect(statusOf(1).fitError).toContain("boom");
  });
});

describe("syncPendingFits", () => {
  it("processes pending and errored activities newest first", async () => {
    addActivity(2, 2000);
    addActivity(3, 3000);
    db.update(activities).set({ fitStatus: "done" }).where(eq(activities.id, 3)).run();
    db.update(activities).set({ fitStatus: "error" }).where(eq(activities.id, 1)).run();
    const order: number[] = [];

    const result = await syncPendingFits(db, {
      fitDir,
      download: async () => buildFit("running"),
      onProgress: (_done, _total, id) => order.push(id),
    });

    expect(order).toEqual([2, 1]);
    expect(result).toEqual({ done: 2, missing: 0, error: 0 });
  });
});
