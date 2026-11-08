import { describe, expect, it } from "vitest";
import { createDb } from "../db";
import { activities, healthDays } from "../db/schema";
import { addDays, dateChunks, HEALTH_KINDS, type HealthFetcher, type HealthKind, syncHealth } from "./health";

describe("dateChunks", () => {
  it("splits an inclusive range into windows of at most maxDays", () => {
    expect(dateChunks("2026-01-01", "2026-01-10", 4)).toEqual([
      ["2026-01-01", "2026-01-04"],
      ["2026-01-05", "2026-01-08"],
      ["2026-01-09", "2026-01-10"],
    ]);
    expect(dateChunks("2026-02-27", "2026-03-02", 31)).toEqual([["2026-02-27", "2026-03-02"]]);
  });

  it("crosses months and years", () => {
    expect(addDays("2025-12-30", 3)).toBe("2026-01-02");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});

function fakeFetchers() {
  const calls: Record<HealthKind, [string, string][]> = { summary: [], sleep: [], hrv: [], weight: [] };
  const make = (kind: HealthKind, maxDays: number): HealthFetcher => ({
    maxDays,
    fetch: async (start, end) => {
      calls[kind].push([start, end]);
      const rows = [];
      for (let d = start; d <= end; d = addDays(d, 1)) rows.push({ date: d, raw: { kind, d } });
      return rows;
    },
  });
  const fetchers = Object.fromEntries(HEALTH_KINDS.map((k) => [k, make(k, k === "summary" ? 360 : 30)])) as Record<
    HealthKind,
    HealthFetcher
  >;
  return { fetchers, calls };
}

describe("syncHealth", () => {
  it("backfills from a week before the first activity, in chunks", async () => {
    const db = createDb(":memory:");
    db.insert(activities)
      .values({
        id: 1,
        typeKey: "running",
        sport: "running",
        startLocal: "2026-08-31 10:00:00",
        startUtc: 0,
        raw: {},
        syncedAt: 0,
      })
      .run();
    const { fetchers, calls } = fakeFetchers();

    const result = await syncHealth(db, { fetchers, today: "2026-10-22" });

    expect(calls.summary).toEqual([["2026-08-24", "2026-10-22"]]);
    expect(calls.sleep[0]).toEqual(["2026-08-24", "2026-09-22"]);
    expect(calls.sleep).toHaveLength(2);
    expect(result.summary).toBe(60);
    expect(db.select().from(healthDays).all()).toHaveLength(240);
  });

  it("then re-reads only the last few days and upserts them", async () => {
    const db = createDb(":memory:");
    const first = fakeFetchers();
    await syncHealth(db, { fetchers: first.fetchers, today: "2026-10-20" });

    const next = fakeFetchers();
    const result = await syncHealth(db, { fetchers: next.fetchers, today: "2026-10-22" });

    expect(next.calls.hrv).toEqual([["2026-10-17", "2026-10-22"]]);
    expect(result.hrv).toBe(6);
    const rows = db
      .select()
      .from(healthDays)
      .all()
      .filter((r) => r.kind === "hrv");
    expect(rows.at(-1)?.date).toBe("2026-10-22");
    expect(new Set(rows.map((r) => r.date)).size).toBe(rows.length);
  });
});
