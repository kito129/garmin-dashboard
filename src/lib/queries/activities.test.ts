import { describe, expect, it } from "vitest";
import { createDb, type Db } from "../db";
import { activities } from "../db/schema";
import { addDays } from "../dates";
import { periodStart } from "../metrics/load";
import { savePadel } from "./annotations";
import { referenceChoices, searchActivities } from "./activities";

type Seed = {
  id: number;
  sport?: string;
  startLocal: string;
  name?: string;
  distanceM?: number;
  movingS?: number;
  durationS?: number;
  elevGainM?: number;
  trainingLoad?: number;
  startLat?: number;
  startLon?: number;
};

function seed(rows: Seed[], db: Db = createDb(":memory:")) {
  for (const r of rows) {
    const sport = r.sport ?? "running";
    db.insert(activities)
      .values({
        id: r.id,
        name: r.name ?? null,
        typeKey: sport,
        sport,
        startLocal: r.startLocal,
        startUtc: Date.parse(r.startLocal.replace(" ", "T") + "Z"),
        distanceM: r.distanceM ?? null,
        movingS: r.movingS ?? null,
        durationS: r.durationS ?? null,
        elevGainM: r.elevGainM ?? null,
        trainingLoad: r.trainingLoad ?? null,
        startLat: r.startLat ?? null,
        startLon: r.startLon ?? null,
        raw: {} as never,
        syncedAt: 0,
      })
      .run();
  }
  return db;
}

const day = (i: number) => `2026-01-01 08:${String(i % 60).padStart(2, "0")}:00`;

describe("searchActivities", () => {
  it("searchActivities clamps a numeric limit to 50, defaults to 20, and null is uncapped", () => {
    const db = seed(Array.from({ length: 60 }, (_, i) => ({ id: i + 1, startLocal: day(i), distanceM: 1000 })));

    expect(searchActivities({}, db).rows).toHaveLength(20);
    expect(searchActivities({ limit: 500 }, db).rows).toHaveLength(50);
    expect(searchActivities({ limit: 0 }, db).rows).toHaveLength(1);
    const all = searchActivities({ limit: null }, db);
    expect(all.rows).toHaveLength(60);
    expect(all.total).toBe(60);
    expect(searchActivities({ limit: 5 }, db).total).toBe(60);
  });

  it("text matches a padel partner only with textAll", () => {
    const db = seed([
      { id: 1, sport: "racket", startLocal: "2026-01-02 18:00:00", name: "Padel", distanceM: 900, durationS: 5400 },
      { id: 2, sport: "racket", startLocal: "2026-01-03 18:00:00", name: "Padel", distanceM: 800, durationS: 3600 },
    ]);
    savePadel(1, { sets: [{ us: 6, them: 4 }], partner: "Marco Rossi", opponents: null }, db);

    expect(searchActivities({ text: "MARCO" }, db).total).toBe(0);
    const res = searchActivities({ text: "MARCO", textAll: true, limit: 0 }, db);
    expect(res.total).toBe(1);
    expect(res.rows.map((a) => a.id)).toEqual([1]);
    expect(res.totals).toEqual({ count: 1, distance: 900, time: 5400, elevGain: 0, load: 0 });
    // The explorer also matches the type key.
    expect(searchActivities({ text: "racket", textAll: true }, db).total).toBe(2);
    expect(searchActivities({ text: "racket" }, db).total).toBe(0);
  });

  it("counts cover the whole history", () => {
    const db = seed([
      { id: 1, startLocal: "2025-01-01 08:00:00", distanceM: 5000, movingS: 1500, durationS: 1600, trainingLoad: 50 },
      { id: 2, startLocal: "2026-02-01 08:00:00", distanceM: 10000, durationS: 3000, elevGainM: 100, trainingLoad: 80 },
      { id: 3, sport: "cycling", startLocal: "2026-02-02 08:00:00", distanceM: 30000, durationS: 3600 },
    ]);
    const res = searchActivities({ sports: ["running"], from: "2026-01-01", limit: null }, db);

    expect(res.counts).toEqual({ running: 2, cycling: 1 });
    expect(res.rows.map((a) => a.id)).toEqual([2]);
    expect(res.totals).toEqual({ count: 1, distance: 10000, time: 3000, elevGain: 100, load: 80 });
    expect(searchActivities({ sports: ["running", "cycling"], limit: null }, db).totals).toEqual({
      count: 3,
      distance: 45000,
      time: 1500 + 3000 + 3600,
      elevGain: 100,
      load: 130,
    });
  });

  it("similarTo returns the activities near the reference", () => {
    const at = { startLat: 45.0, startLon: 9.0 };
    const db = seed([
      { id: 1, startLocal: "2026-01-01 08:00:00", distanceM: 10000, ...at },
      { id: 2, startLocal: "2026-01-05 08:00:00", distanceM: 10500, ...at },
      { id: 3, startLocal: "2026-01-09 08:00:00", distanceM: 9800, startLat: 45.001, startLon: 9.0 },
      { id: 4, startLocal: "2026-01-10 08:00:00", distanceM: 15000, ...at }, // too long
      { id: 5, startLocal: "2026-01-11 08:00:00", distanceM: 10000, startLat: 45.1, startLon: 9.0 }, // too far
      { id: 6, sport: "cycling", startLocal: "2026-01-12 08:00:00", distanceM: 10000, ...at },
    ]);

    const res = searchActivities({ similarTo: 1, limit: null }, db);
    expect(res.rows.map((a) => a.id)).toEqual([3, 2]);
    expect(res.total).toBe(2);
    expect(searchActivities({ similarTo: 1, from: "2026-01-06", limit: null }, db).rows.map((a) => a.id)).toEqual([3]);
    expect(searchActivities({ similarTo: 99 }, db)).toMatchObject({ total: 0, rows: [] });
  });

  it("week totals split on Monday", () => {
    const db = seed([
      { id: 1, startLocal: "2026-11-08 23:59:59", distanceM: 1000, movingS: 100, trainingLoad: 10 }, // Sunday, last week
      { id: 2, startLocal: "2026-11-09 00:00:00", distanceM: 2000, movingS: 200, trainingLoad: 20 }, // Monday, this week
      { id: 3, sport: "cycling", startLocal: "2026-11-12 18:00:00", distanceM: 4000, durationS: 400, trainingLoad: 40 },
      { id: 4, startLocal: "2026-11-02 07:00:00", distanceM: 8000, movingS: 800, trainingLoad: 80 }, // last Monday
      { id: 5, startLocal: "2026-10-31 07:00:00", distanceM: 16000, movingS: 1600, trainingLoad: 160 }, // two weeks back
    ]);
    const today = "2026-11-12"; // a Thursday
    const thisWeek = periodStart(today, "week");
    const lastWeek = periodStart(addDays(today, -7), "week");
    expect([thisWeek, lastWeek]).toEqual(["2026-11-09", "2026-11-02"]);

    // The dashboard's Week widget: this week has no upper bound, last week ends the day before this one starts.
    const now = searchActivities({ from: thisWeek, limit: 1 }, db).totals;
    const before = searchActivities({ from: lastWeek, to: addDays(thisWeek, -1), limit: 1 }, db).totals;
    expect(now).toEqual({ count: 2, distance: 6000, time: 600, elevGain: 0, load: 60 });
    expect(before).toEqual({ count: 2, distance: 9000, time: 900, elevGain: 0, load: 90 });
  });
});

describe("referenceChoices", () => {
  const dur = { durationS: 3600 };

  it("referenceChoices keeps the goal's own reference outside the distance band", () => {
    const db = seed([
      { id: 1, startLocal: "2026-01-01 08:00:00", distanceM: 10000, ...dur }, // in the band
      { id: 2, startLocal: "2026-01-02 08:00:00", distanceM: 21000, ...dur }, // out of the band
      { id: 3, startLocal: "2026-01-03 08:00:00", distanceM: 21000, ...dur }, // out, not the reference
    ]);

    const rows = referenceChoices({ sport: "running", distanceKm: 10, includeId: 2 }, db);
    expect(rows.map((a) => a.id)).toEqual([2, 1]);
  });

  it("referenceChoices takes the band as plus or minus 35 percent, inclusive", () => {
    const db = seed([
      { id: 1, startLocal: "2026-01-01 08:00:00", distanceM: 13500, ...dur },
      { id: 2, startLocal: "2026-01-02 08:00:00", distanceM: 6500, ...dur },
      { id: 3, startLocal: "2026-01-03 08:00:00", distanceM: 13600, ...dur },
      { id: 4, startLocal: "2026-01-04 08:00:00", ...dur },
    ]);

    expect(referenceChoices({ sport: "running", distanceKm: 10 }, db).map((a) => a.id)).toEqual([2, 1]);
    // No distance (or zero) accepts any, including activities without a distance.
    expect(referenceChoices({ sport: "running" }, db).map((a) => a.id)).toEqual([4, 3, 2, 1]);
    expect(referenceChoices({ sport: "running", distanceKm: 0 }, db)).toHaveLength(4);
  });

  it("referenceChoices needs a duration, the sport and a start before the event day", () => {
    const db = seed([
      { id: 1, startLocal: "2026-01-01 08:00:00", ...dur },
      { id: 2, startLocal: "2026-01-02 08:00:00" }, // no duration
      { id: 3, sport: "cycling", startLocal: "2026-01-03 08:00:00", ...dur },
      { id: 4, startLocal: "2026-02-01 08:00:00", ...dur }, // on the event day
      { id: 5, startLocal: "2026-02-02 08:00:00", ...dur }, // after it
    ]);

    expect(referenceChoices({ sport: "running", before: "2026-02-01" }, db).map((a) => a.id)).toEqual([1]);
    expect(referenceChoices({ sport: "running" }, db).map((a) => a.id)).toEqual([5, 4, 1]);
    expect(referenceChoices({ sport: "cycling" }, db).map((a) => a.id)).toEqual([3]);
  });

  it("referenceChoices lets multisport goals pick runs only", () => {
    const db = seed([
      { id: 1, startLocal: "2026-01-01 08:00:00", ...dur },
      { id: 2, sport: "cycling", startLocal: "2026-01-02 08:00:00", ...dur },
    ]);

    expect(referenceChoices({ sport: "multisport" }, db).map((a) => a.id)).toEqual([1]);
  });

  it("referenceChoices filters first, then keeps the 40 newest", () => {
    const rows: Seed[] = Array.from({ length: 45 }, (_, i) => ({
      id: i + 1,
      startLocal: `${addDays("2026-01-01", i)} 08:00:00`,
      ...dur,
    }));
    const db = seed(rows);
    seed([{ id: 100, sport: "cycling", startLocal: "2027-01-01 08:00:00", ...dur }], db);

    const choices = referenceChoices({ sport: "running" }, db);
    expect(choices).toHaveLength(40);
    expect(choices[0].id).toBe(45);
    expect(choices.some((a) => a.id === 100)).toBe(false);
  });
});
