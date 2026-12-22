import { describe, expect, it, vi } from "vitest";
import { createDb } from "../db";
import { activities } from "../db/schema";
import { acquireLease } from "../jobs/lease";
import type { ActivitySummary } from "../garmin/types";
import { log } from "../log";

// startSync talks to Garmin; here only the database lease matters, so the sync steps are stubbed.
// By default the activity step never finishes, so a started sync keeps holding the lock.
vi.mock("./activities", () => ({ syncActivities: vi.fn(() => new Promise(() => {})) }));
vi.mock("./health", () => ({ syncHealth: vi.fn(async () => ({})) }));
vi.mock("./fit", () => ({ syncPendingFits: vi.fn(async () => ({ done: 0, missing: 0, error: 0 })) }));

vi.mock("../queries/sync-state", async (importOriginal) => {
  const original = await importOriginal<typeof import("../queries/sync-state")>();
  return { ...original, setState: vi.fn(original.setState) };
});

let db = createDb(":memory:");
vi.mock("../db", async (importOriginal) => ({ ...(await importOriginal<typeof import("../db")>()), getDb: () => db }));

const { claimSync, getSyncStatus, releaseSync, startSync, syncNow } = await import("./run");
const { syncActivities } = await import("./activities");
const { syncPendingFits } = await import("./fit");
const { setState } = await import("../queries/sync-state");

const activitiesResult = { fetched: 0, created: 0, skipped: 0, since: null };

describe("sync lock", () => {
  it("lets only one sync run at a time and reports it as running", () => {
    const first = startSync();
    const second = startSync();

    expect(first.started).toBe(true);
    expect(second.started).toBe(false);
    expect(second.report.startedAt).toBe(first.report.startedAt);
    expect(getSyncStatus(db).running).toBe(true);
  });
});

describe("startSync", () => {
  it("startSync logs a failed background run instead of rejecting", async () => {
    db = createDb(":memory:");
    vi.mocked(syncActivities).mockResolvedValueOnce(activitiesResult);
    vi.mocked(setState).mockImplementationOnce(() => {
      throw new Error("SQLITE_BUSY");
    });
    const logged = vi.spyOn(log, "error").mockImplementation(() => {});

    startSync();

    await vi.waitFor(() =>
      expect(logged).toHaveBeenCalledWith("background sync run failed", { job: "sync", error: expect.any(Error) }),
    );
    expect(getSyncStatus(db).running).toBe(false);
    logged.mockRestore();
  });
});

describe("releaseSync", () => {
  it("frees the lock for its owner only", () => {
    const local = createDb(":memory:");
    const claim = claimSync(local, {})!;

    releaseSync(local, "someone-else");
    expect(getSyncStatus(local).running).toBe(true);
    releaseSync(local, claim.owner);
    expect(getSyncStatus(local).running).toBe(false);
  });
});

describe("syncNow", () => {
  it("returns null while another owner holds the sync lock", async () => {
    const other = createDb(":memory:");
    acquireLease(other, "sync_lock", "other", {}, 60_000);
    vi.mocked(syncActivities).mockClear();

    expect(await syncNow({}, other)).toBeNull();
    expect(syncActivities).not.toHaveBeenCalled();
  });

  it("writes last_sync and releases the lock", async () => {
    const own = createDb(":memory:");
    vi.mocked(syncActivities).mockResolvedValueOnce(activitiesResult);

    const report = await syncNow({}, own);

    expect(report?.error).toBeUndefined();
    expect(getSyncStatus(own).last).not.toBeNull();
    expect(getSyncStatus(own).running).toBe(false);
  });

  it("with reparse marks every FIT pending before the FIT step", async () => {
    const own = createDb(":memory:");
    own
      .insert(activities)
      .values({
        id: 1,
        typeKey: "running",
        sport: "running",
        startLocal: "2026-01-01 08:00:00",
        startUtc: 0,
        raw: {} as ActivitySummary,
        fitStatus: "done",
        syncedAt: 0,
      })
      .run();
    vi.mocked(syncActivities).mockResolvedValueOnce(activitiesResult);
    let statusAtFitStep: string | undefined;
    vi.mocked(syncPendingFits).mockImplementationOnce(async () => {
      statusAtFitStep = own.select().from(activities).get()?.fitStatus;
      return { done: 0, missing: 0, error: 0 };
    });

    await syncNow({ reparse: true }, own);

    expect(statusAtFitStep).toBe("pending");
  });
});
