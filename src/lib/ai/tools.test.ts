import type { Tool } from "ai";
import { describe, expect, it } from "vitest";
import { createDb, type Db } from "../db";
import { healthDays } from "../db/schema";
import type { ActivitySummary } from "../garmin/types";
import { saveNote } from "../queries/annotations";
import { activatePlan, createPlan, createWorkout } from "../queries/plans";
import { getProposal } from "../queries/proposals";
import { toActivityRow, upsertActivities } from "../sync/activities";
import { toolLabel } from "./tool-labels";
import { coachTools } from "./tools";

function activity(id: number, date: string, typeKey: string, extra: Partial<ActivitySummary> = {}): ActivitySummary {
  return {
    activityId: id,
    activityName: `${typeKey} ${id}`,
    activityType: { typeKey },
    startTimeLocal: `${date} 18:00:00`,
    startTimeGMT: `${date} 16:00:00`,
    beginTimestamp: Date.parse(`${date}T16:00:00Z`),
    distance: 10_000,
    duration: 3_000,
    movingDuration: 3_000,
    averageSpeed: 3.3,
    activityTrainingLoad: 100,
    ...extra,
  };
}

function seed(): Db {
  const db = createDb(":memory:");
  upsertActivities(
    db,
    [
      activity(1, "2026-10-01", "running"),
      activity(2, "2026-10-08", "running", {
        distance: 21_100,
        eventType: { typeKey: "race" },
        activityName: "Lake half",
      }),
      activity(3, "2026-10-10", "paddelball", { duration: 5_400, distance: 900, activityTrainingLoad: 45 }),
      activity(4, "2026-10-15", "mountain_biking", {
        distance: 40_000,
        duration: 7_200,
        movingDuration: 7_000,
        activityTrainingLoad: 180,
      }),
    ].map((a) => toActivityRow(a, 0)!),
  );
  saveNote(1, "Calf tight", db);
  return db;
}

// Runs a tool the way the AI SDK would; the options are ignored by these tools.
const call = async <I, O>(t: Tool<I, O>, input: I) =>
  (await t.execute!(input, { toolCallId: "t", messages: [] } as never)) as O;

describe("coach tools", () => {
  it("finds activities by sport, text, race flag and sort order", async () => {
    const tools = coachTools({ db: seed(), today: "2026-10-24" });
    const runs = await call(tools.findActivities, { sport: "running" });
    expect(runs.total).toBe(2);
    expect(runs.activities.map((a) => a.id)).toEqual([2, 1]);

    expect((await call(tools.findActivities, { text: "calf" })).activities.map((a) => a.id)).toEqual([1]);
    expect((await call(tools.findActivities, { raceOnly: true })).activities[0]).toMatchObject({
      id: 2,
      name: "Lake half",
      race: true,
    });
    expect((await call(tools.findActivities, { sortBy: "load", limit: 1 })).activities[0].id).toBe(4);
    expect((await call(tools.findActivities, { from: "2026-10-09", to: "2026-10-10" })).activities[0]).toMatchObject({
      id: 3,
      type: "Padel",
      durationMin: 90,
    });
  });

  it("reads and compares activities, and reports unknown ids", async () => {
    const tools = coachTools({ db: seed(), today: "2026-10-24" });
    const detail = await call(tools.getActivity, { id: 1 });
    expect(detail).toMatchObject({ activity: { name: "running 1", distanceKm: 10 }, athleteNote: "Calf tight" });
    expect(await call(tools.getActivity, { id: 99 })).toEqual({ error: "No activity with id 99" });

    const compared = await call(tools.compareActivities, { ids: [1, 2] });
    expect(compared.activities.map((a) => ("name" in a ? a.name : a.id))).toEqual(["running 1", "Lake half"]);
  });

  it("summarises training load per week with the current form", async () => {
    const load = await call(coachTools({ db: seed(), today: "2026-10-24" }).getTrainingLoad, { from: "2026-09-28" });
    expect(load.periods.map((p) => p.start)).toEqual(["2026-09-28", "2026-10-05", "2026-10-12", "2026-10-19"]);
    expect(load.periods[1]).toMatchObject({ sessions: 2, load: 145, km: 22 });
    expect(load.periods[1].hoursBySport).toHaveProperty("Racket sports");
    expect(load.now?.fitnessCtl).toBeGreaterThan(0);
  });

  it("returns health day by day for short ranges and weekly averages for long ones", async () => {
    const db = seed();
    db.insert(healthDays)
      .values({ kind: "summary", date: "2026-10-20", raw: { heartRate: { restingValue: 51 } }, syncedAt: 0 })
      .run();
    const tools = coachTools({ db, today: "2026-10-24" });
    const short = await call(tools.getHealth, {});
    expect(short).toMatchObject({ days: 14 });
    expect(short.daily?.find((d) => d.date === "2026-10-20")?.restingHr).toBe(51);
    const long = await call(tools.getHealth, { from: "2026-08-01" });
    expect(long.weekly?.length).toBeGreaterThan(10);
  });

  it("labels tool calls for the chat", () => {
    expect(toolLabel("findActivities", "running")).toBe("Searching activities…");
    expect(toolLabel("findActivities", "done", { total: 1 })).toBe("Looked up 1 activity");
    expect(toolLabel("getHealth", "done", { days: 14 })).toBe("Checked 14 days of health data");
    expect(toolLabel("somethingNew", "done")).toBe("Used somethingNew");
  });

  it("reads the active plan's week and turns suggestions into proposals, never changes", async () => {
    const db = seed();
    const tools = coachTools({ db, today: "2026-10-28", threadId: "t1" });
    expect(await call(tools.getPlanWeek, {})).toMatchObject({
      error: expect.stringMatching(/no active training plan/),
    });

    const plan = createPlan({ name: "Base", startDate: "2026-10-26", endDate: "2026-12-20" }, db);
    activatePlan(plan.id, db);
    const w = createWorkout(
      plan.id,
      {
        date: "2026-10-30",
        sport: "running",
        kind: "intervals",
        title: "Intervals",
        durationS: 3000,
        intensity: "high",
        fixed: false,
        status: "planned",
      },
      db,
    );
    const week = await call(tools.getPlanWeek, {});
    expect(week).toMatchObject({
      plan: "Base",
      weekStart: "2026-10-26",
      sessions: [{ id: w.id, title: "Intervals", sport: "running", plannedMin: 50, state: "upcoming" }],
    });

    expect(
      await call(tools.proposePlanChanges, { summary: "x", changes: [{ op: "skip", workoutId: 999 }] }),
    ).toMatchObject({ error: expect.stringMatching(/999/) });
    const proposed = await call(tools.proposePlanChanges, {
      summary: "Rest after poor sleep",
      changes: [{ op: "move", workoutId: w.id, toDate: "2026-10-31" }],
    });
    expect(proposed).toMatchObject({ changes: ["Move Fri 30 Oct: Intervals (50 min) → Sat 31 Oct"] });
    const p = getProposal((proposed as { proposalId: number }).proposalId, db);
    expect(p).toMatchObject({ status: "pending", origin: "chat", threadId: "t1" });
  });
});
