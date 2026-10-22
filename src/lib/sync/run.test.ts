import { describe, expect, it, vi } from "vitest";
import { createDb } from "../db";

// startSync talks to Garmin; here only the database lease matters, so the sync steps are stubbed.
vi.mock("./activities", () => ({ syncActivities: vi.fn(() => new Promise(() => {})) }));

const db = createDb(":memory:");
vi.mock("../db", async (importOriginal) => ({ ...(await importOriginal<typeof import("../db")>()), getDb: () => db }));

const { getSyncStatus, startSync } = await import("./run");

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
