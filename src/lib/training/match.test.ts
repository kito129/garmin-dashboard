import { describe, expect, it } from "vitest";
import { calibrate } from "./estimate";
import { workoutState, weekSummary } from "./compliance";
import { type MatchActivity, type MatchPlanned, matchWorkouts } from "./match";

const p = (id: number, date: string, sport: MatchPlanned["sport"], minutes: number, extra: Partial<MatchPlanned> = {}): MatchPlanned => ({
  id,
  date,
  slot: 0,
  sport,
  kind: "easy",
  durationS: minutes * 60,
  activityId: null,
  status: "planned",
  ...extra,
});
const a = (id: number, date: string, sport: MatchActivity["sport"], minutes: number, hour = 18): MatchActivity => ({
  id,
  date,
  startUtc: Date.parse(`${date}T${String(hour).padStart(2, "0")}:00:00Z`),
  sport,
  seconds: minutes * 60,
});

describe("matchWorkouts", () => {
  it("pairs same-day sessions by sport and closest duration, two in a day included", () => {
    const { matches, unplanned } = matchWorkouts(
      [p(1, "2026-10-27", "running", 45), p(2, "2026-10-27", "strength", 30, { slot: 1 }), p(3, "2026-10-28", "running", 60)],
      [a(10, "2026-10-27", "strength", 35, 19), a(11, "2026-10-27", "running", 50, 7), a(12, "2026-10-28", "hiking", 60)],
      "2026-11-02",
    );
    expect(matches.map((m) => [m.plannedId, m.activityId])).toEqual([
      [1, 11],
      [2, 10],
    ]);
    expect(unplanned).toEqual([12]); // a hike does not fulfil a planned run
  });

  it("matches a past session done a day early within the same week, but not across weeks", () => {
    const { matches } = matchWorkouts(
      [p(1, "2026-10-29", "running", 45), p(2, "2026-11-02", "running", 45)],
      [a(10, "2026-10-28", "running", 40), a(11, "2026-11-01", "running", 45)],
      "2026-11-04",
    );
    expect(matches).toEqual([{ plannedId: 1, activityId: 10, shiftDays: -1, manual: false }]);
  });

  it("does not shift future sessions, ignores skipped ones and honours manual links", () => {
    const { matches } = matchWorkouts(
      [p(1, "2026-10-30", "running", 45), p(2, "2026-10-27", "running", 45, { status: "skipped" }), p(3, "2026-10-28", "running", 90, { activityId: 12 })],
      [a(10, "2026-10-29", "running", 45), a(11, "2026-10-27", "running", 45), a(12, "2026-10-28", "hiking", 120)],
      "2026-10-29",
    );
    expect(matches).toEqual([{ plannedId: 3, activityId: 12, shiftDays: 0, manual: true }]);
  });

  it("rejects pairs more than three times off, and lets cross-training take any aerobic sport", () => {
    expect(matchWorkouts([p(1, "2026-10-27", "running", 90)], [a(10, "2026-10-27", "running", 20)], "2026-10-28").matches).toEqual([]);
    expect(matchWorkouts([p(1, "2026-10-27", "other", 60, { kind: "cross" })], [a(10, "2026-10-27", "cycling", 70)], "2026-10-28").matches).toHaveLength(1);
  });
});

describe("compliance", () => {
  it("rates each workout and the week", () => {
    expect(workoutState({ date: "2026-10-27", status: "planned", durationS: 3600 }, 3000, true, "2026-10-29")).toBe("done");
    expect(workoutState({ date: "2026-10-27", status: "planned", durationS: 3600 }, 2000, true, "2026-10-29")).toBe("partial");
    expect(workoutState({ date: "2026-10-27", status: "planned", durationS: 3600 }, null, false, "2026-10-29")).toBe("missed");
    expect(workoutState({ date: "2026-10-29", status: "planned", durationS: 3600 }, null, false, "2026-10-29")).toBe("today");

    const planned = [
      { ...p(1, "2026-10-27", "running", 60), intensity: "low" as const },
      { ...p(2, "2026-10-29", "running", 50, { kind: "intervals" }), intensity: "high" as const },
    ];
    const acts = [{ ...a(10, "2026-10-27", "running", 75), trainingLoad: 120 }, { ...a(11, "2026-10-30", "racket", 90), trainingLoad: 45 }];
    const { matches } = matchWorkouts(planned, acts, "2026-11-02");
    const summary = weekSummary(planned, acts, matches, calibrate([]));
    expect(summary.plannedSeconds).toBe(110 * 60);
    expect(summary.doneSeconds).toBe(60 * 60); // capped at the planned hour
    expect(summary.compliance).toBeCloseTo(60 / 110, 5);
    expect(summary.keySessions).toEqual({ done: 0, total: 1 });
    expect(summary.actualLoad).toBe(165);
    expect(summary.bySport.racket).toEqual({ plannedSeconds: 0, actualSeconds: 5400 });
  });
});
