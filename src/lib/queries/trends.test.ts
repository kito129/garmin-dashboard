import { describe, expect, it } from "vitest";
import { createDb } from "../db";
import { activities } from "../db/schema";
import { trendsData } from "./trends";

type Seed = { id: number; sport: string; startLocal: string; trainingLoad: number | null; movingS?: number };

function seed(rows: Seed[]) {
  const db = createDb(":memory:");
  for (const r of rows) {
    db.insert(activities)
      .values({
        id: r.id,
        typeKey: r.sport,
        sport: r.sport,
        startLocal: r.startLocal,
        startUtc: Date.parse(r.startLocal.replace(" ", "T") + "Z"),
        trainingLoad: r.trainingLoad,
        movingS: r.movingS ?? 3600,
        raw: {} as never,
        syncedAt: 0,
      })
      .run();
  }
  return db;
}

const base = { to: "2026-03-31", sport: "all", period: "week", metric: "time" } as const;

describe("trendsData", () => {
  it("trendsData scopes volume, calendar and frequency to the sport and lists sports over all history", () => {
    const db = seed([
      { id: 1, sport: "swimming", startLocal: "2025-12-01 08:00:00", trainingLoad: 40 },
      { id: 2, sport: "running", startLocal: "2026-03-02 08:00:00", trainingLoad: 60 },
      { id: 3, sport: "cycling", startLocal: "2026-03-03 08:00:00", trainingLoad: 80 },
      { id: 4, sport: "running", startLocal: "2026-03-04 08:00:00", trainingLoad: 70 },
    ]);
    const data = trendsData({ ...base, from: "2026-03-01", sport: "running" }, db);

    expect(data.sports).toEqual(["running", "cycling", "swimming"]);
    expect(data.volume.count).toBe(2);
    expect(Object.keys(data.volume.bySport)).toEqual(["running"]);
    expect(data.volume.periods[0]).toBe("2026-02-23");
    expect(data.volume.bySport.running![1]).toBe(2);
    expect(data.calendar.days).toEqual([
      ["2026-03-04", 70],
      ["2026-03-02", 60],
    ]);
    expect(data.calendar.max).toBe(70);
    expect(data.frequency.weekdays.reduce((sum, b) => sum + b.value, 0)).toBe(2);
    expect(data.frequency.months.map((m) => m.value)).toEqual([2]);
    // Fitness covers every sport whatever the filter.
    expect(data.load.find((d) => d.date === "2026-03-03")?.load).toBe(80);
  });

  it("load warms up on activities before from", () => {
    const db = seed([
      { id: 1, sport: "running", startLocal: "2026-01-10 08:00:00", trainingLoad: 100 },
      { id: 2, sport: "running", startLocal: "2026-03-10 08:00:00", trainingLoad: 50 },
    ]);
    const data = trendsData({ ...base, from: "2026-03-01" }, db);

    expect(data.load[0].date).toBe("2026-03-01");
    expect(data.load[0].ctl).toBeGreaterThan(0);
    expect(data.load.at(-1)!.date).toBe("2026-03-31");
  });

  it("calendar keeps a zero-load day", () => {
    const db = seed([
      { id: 1, sport: "strength", startLocal: "2026-03-05 08:00:00", trainingLoad: null },
      { id: 2, sport: "running", startLocal: "2026-03-06 08:00:00", trainingLoad: 20 },
    ]);
    const data = trendsData({ ...base, from: "2026-03-01" }, db);

    expect(data.calendar.days).toEqual([
      ["2026-03-06", 20],
      ["2026-03-05", 0],
    ]);
    expect(data.calendar.max).toBe(50);
  });

  it("from omitted starts at the earliest activity", () => {
    const db = seed([
      { id: 1, sport: "running", startLocal: "2026-03-06 08:00:00", trainingLoad: 20 },
      { id: 2, sport: "running", startLocal: "2025-11-20 18:30:00", trainingLoad: 30 },
    ]);
    const data = trendsData(base, db);

    expect(data.from).toBe("2025-11-20");
    expect(data.to).toBe("2026-03-31");
    expect(data.volume.count).toBe(2);
    expect(data.load[0].date).toBe("2025-11-20");
  });

  it("from omitted with no activities starts a year before to", () => {
    const data = trendsData(base, createDb(":memory:"));

    expect(data.from).toBe("2025-03-31");
    expect(data.volume.count).toBe(0);
    expect(data.load).toEqual([]);
  });
});
