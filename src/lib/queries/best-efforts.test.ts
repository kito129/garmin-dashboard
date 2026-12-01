import { describe, expect, it } from "vitest";
import { createDb } from "../db";
import { activities } from "../db/schema";
import { bestEfforts } from "./best-efforts";

type Seed = { id: number; sport?: string; startLocal: string; best5k?: number };

function seed(rows: Seed[]) {
  const db = createDb(":memory:");
  for (const r of rows) {
    const sport = r.sport ?? "running";
    db.insert(activities)
      .values({
        id: r.id,
        typeKey: sport,
        sport,
        startLocal: r.startLocal,
        startUtc: Date.parse(r.startLocal.replace(" ", "T") + "Z"),
        raw: (r.best5k ? { fastestSplit_5000: r.best5k } : {}) as never,
        syncedAt: 0,
      })
      .run();
  }
  return db;
}

describe("bestEfforts", () => {
  it("bestEfforts keeps the first run on a tie, newest first", () => {
    const db = seed([
      { id: 1, startLocal: "2026-02-01 08:00:00", best5k: 1500 },
      { id: 2, startLocal: "2026-03-01 08:00:00", best5k: 1500 },
      { id: 3, startLocal: "2026-03-05 08:00:00", sport: "cycling", best5k: 1000 },
    ]);
    const data = bestEfforts({ from: "2026-01-01", to: "2026-03-31" }, db);

    const best = data.bests.find((b) => b.key === "best5k")!;
    expect(best).toEqual({ key: "best5k", label: "5 km", meters: 5000, seconds: 1500, best: expect.anything() });
    expect(best.best).toEqual({ id: 2, startLocal: "2026-03-01 08:00:00" });
    expect(data.rows.map((r) => r.effort.key)).toEqual(["best5k"]);
    expect(data.rows[0].series.best?.id).toBe(2);
  });

  it("from omitted starts at the earliest run", () => {
    const db = seed([
      { id: 1, startLocal: "2025-06-10 08:00:00", best5k: 1600 },
      { id: 2, startLocal: "2026-03-01 08:00:00", best5k: 1500 },
      { id: 3, sport: "cycling", startLocal: "2025-01-01 08:00:00" },
    ]);
    const data = bestEfforts({ to: "2026-03-31" }, db);

    expect(data.window).toEqual({ from: "2025-06-10", to: "2026-03-31" });
    expect(data.rows[0].series.dots.map((d) => d.id)).toEqual([1, 2]);
  });

  it("a window after the old runs keeps the carry-in row and the bests over every run", () => {
    const db = seed([{ id: 1, startLocal: "2025-06-10 08:00:00", best5k: 1600 }]);
    const data = bestEfforts({ from: "2026-01-01", to: "2026-03-31" }, db);

    expect(data.rows).toHaveLength(1);
    expect(data.rows[0].series.dots).toEqual([]);
    expect(data.rows[0].series.carryIn).toBe(1600);
    expect(data.bests.find((b) => b.key === "best5k")?.best?.id).toBe(1);
  });

  it("without runs starts a year before to and has no rows or records", () => {
    const data = bestEfforts({ to: "2026-03-31" }, createDb(":memory:"));

    expect(data.window.from).toBe("2025-03-31");
    expect(data.rows).toEqual([]);
    expect(data.bests.every((b) => b.best === null)).toBe(true);
  });
});
