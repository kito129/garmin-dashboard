import { describe, expect, it } from "vitest";
import { createDb, type Db } from "../../db";
import { healthDays } from "../../db/schema";
import type { ActivitySummary } from "../../garmin/types";
import { listActivities } from "../../queries/activities";
import type { ActivityDetail } from "../../queries/activity-detail";
import { saveNote, savePadel } from "../../queries/annotations";
import { toActivityRow, upsertActivities } from "../../sync/activities";
import { hashOf } from "../hash";
import { buildActivityContext } from "./activity";

function run(id: number, date: string, extra: Partial<ActivitySummary> = {}): ActivitySummary {
  return {
    activityId: id,
    activityName: `Run ${id}`,
    activityType: { typeKey: "running" },
    startTimeLocal: `${date} 18:00:00`,
    startTimeGMT: `${date} 16:00:00`,
    beginTimestamp: Date.parse(`${date}T16:00:00Z`),
    distance: 3_500,
    duration: 1_200,
    movingDuration: 1_150,
    averageSpeed: 3.04,
    averageHR: 150,
    activityTrainingLoad: 80,
    startLatitude: 46.1,
    startLongitude: 8.29,
    trainingEffectLabel: "AEROBIC_BASE",
    fastestSplit_1000: 290,
    ...extra,
  };
}

function seed(db: Db, summaries: ActivitySummary[]) {
  upsertActivities(
    db,
    summaries.map((s) => toActivityRow(s, 0)!),
  );
}

// 3.5 km at a steady 3 m/s, one sample per second, climbing 1 m every 100 m.
function steadyStreams() {
  const t = Array.from({ length: 1168 }, (_, i) => i);
  return { t, dist: t.map((s) => s * 3), hr: t.map(() => 150), alt: t.map((s) => 300 + Math.floor((s * 3) / 100)) };
}

function detailOf(db: Db, id: number, streams = steadyStreams()): ActivityDetail {
  const row = listActivities(db).find((a) => a.id === id)!;
  return {
    activity: { ...row, raw: {}, syncedAt: 0, fitError: null } as unknown as ActivityDetail["activity"],
    raw: run(id, row.startLocal.slice(0, 10)) as Record<string, unknown>,
    streams,
    laps: [],
    session: { avgTemperature: 18.6, workoutRpe: 40, workoutFeel: 75 },
    timeInZone: [
      {
        referenceMesg: "session",
        timeInHrZone: [0, 100, 600, 400, 50, 0],
        hrZoneHighBoundary: [99, 115, 137, 158, 178, 198],
      },
    ],
    lengths: [],
  };
}

describe("buildActivityContext", () => {
  it("summarises the activity with splits, zones, perceived effort and annotations", () => {
    const db = createDb(":memory:");
    seed(db, [run(1, "2026-10-20")]);
    saveNote(1, "Legs heavy after padel", db);
    const ctx = buildActivityContext(detailOf(db, 1), { all: listActivities(db), db });

    expect(ctx.activity).toMatchObject({
      type: "Running",
      start: "2026-10-20 18:00",
      durationMin: 19,
      distanceKm: 3.5,
      pace: "5:29 /km",
      avgHr: 150,
      trainingLoad: 80,
      primaryBenefit: "aerobic base",
      temperatureC: 19,
      rpe: "4/10",
      feel: "strong",
    });
    expect(ctx.splits?.everyKm).toBe(1);
    expect(ctx.splits?.rows).toHaveLength(4);
    expect(ctx.splits?.rows[0]).toMatchObject({ n: 1, pace: "5:33 /km", hr: 150 });
    expect(ctx.splits?.rows[3]).toMatchObject({ n: 4, partialKm: 0.5 });
    expect(ctx.hrZones).toEqual([
      { zone: 1, bpm: "99-115", pct: 9 },
      { zone: 2, bpm: "115-137", pct: 52 },
      { zone: 3, bpm: "137-158", pct: 35 },
      { zone: 4, bpm: "158-178", pct: 4 },
      { zone: 5, bpm: "178-198", pct: 0 },
    ]);
    expect(ctx.bestEfforts).toEqual({ "1 km": "4:50" });
    expect(ctx.athleteNote).toBe("Legs heavy after padel");
    expect(ctx.laps).toBeUndefined();
    expect(ctx.recovery).toBeUndefined();
  });

  it("only looks at earlier activities and at data from the activity's own day", () => {
    const db = createDb(":memory:");
    seed(db, [run(1, "2026-10-10"), run(2, "2026-10-17"), run(3, "2026-10-20"), run(4, "2026-10-22")]);
    db.insert(healthDays)
      .values([
        { kind: "summary", date: "2026-10-20", raw: { heartRate: { restingValue: 55 } }, syncedAt: 0 },
        {
          kind: "hrv",
          date: "2026-10-20",
          raw: { lastNightAvg: 48, baseline: { balancedLow: 52, balancedUpper: 70 }, status: "UNBALANCED" },
          syncedAt: 0,
        },
        { kind: "summary", date: "2026-10-21", raw: { heartRate: { restingValue: 70 } }, syncedAt: 0 },
      ])
      .run();
    const all = listActivities(db);
    const before = buildActivityContext(detailOf(db, 3), { all, db });

    expect(before.similarEarlier?.map((s) => s.date)).toEqual(["2026-10-17", "2026-10-10"]);
    expect(before.previous7Days?.map((s) => s.daysBefore)).toEqual([3]);
    expect(before.recovery).toMatchObject({
      restingHr: 55,
      hrvLastNightMs: 48,
      hrvBaselineMs: "52-70",
      hrvStatus: "unbalanced",
    });
    expect(before.trainingLoad?.fitnessCtl).toBeGreaterThan(0);

    // A later run, a later health day and a note on another activity change nothing.
    seed(db, [run(5, "2026-10-23")]);
    savePadel(4, { sets: [{ us: 6, them: 3 }], partner: null, opponents: null }, db);
    const after = buildActivityContext(detailOf(db, 3), { all: listActivities(db), db });
    expect(hashOf(after)).toBe(hashOf(before));
  });

  it("describes a padel match by its score instead of pace", () => {
    const db = createDb(":memory:");
    seed(db, [
      run(7, "2026-10-21", {
        activityType: { typeKey: "paddelball" },
        distance: 940,
        movingDuration: 1_620,
        duration: 5_520,
      }),
    ]);
    savePadel(
      7,
      {
        sets: [
          { us: 6, them: 4 },
          { us: 3, them: 6 },
          { us: 10, them: 8, superTiebreak: true },
        ],
        partner: "Luca",
        opponents: null,
      },
      db,
    );
    const ctx = buildActivityContext(detailOf(db, 7, { t: [0] } as never), { all: listActivities(db), db });

    expect(ctx.activity.durationMin).toBe(92); // the whole match, not the 27 "moving" minutes
    expect(ctx.activity.pace).toBeUndefined();
    expect(ctx.activity.distanceKm).toBeUndefined(); // wrist movement, not a distance
    expect(ctx.padel).toEqual({ result: "won", sets: "6-4 3-6 [10-8]", partner: "Luca" });
    expect(ctx.splits).toBeUndefined();
  });
});
