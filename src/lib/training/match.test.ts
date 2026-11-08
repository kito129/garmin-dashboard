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
      [p(1, "2026-10-27", "running", 45), p(2, "2026-10-27", "strength", 30, { slot: 1 }), p(3, "2026-10-28", "running", 60, { kind: "tempo" })],
      [a(10, "2026-10-27", "strength", 35, 19), a(11, "2026-10-27", "running", 50, 7), a(12, "2026-10-28", "hiking", 60)],
      "2026-11-02",
    );
    expect(matches.map((m) => [m.plannedId, m.activityId, m.specificity])).toEqual([
      [1, 11, 1],
      [2, 10, 1],
    ]);
    expect(unplanned).toEqual([12]); // a hike never stands in for a tempo run
  });

  it("matches a past session done a day early within the same week, but not across weeks", () => {
    const { matches } = matchWorkouts(
      [p(1, "2026-10-29", "running", 45), p(2, "2026-11-02", "running", 45)],
      [a(10, "2026-10-28", "running", 40), a(11, "2026-11-01", "running", 45)],
      "2026-11-04",
    );
    expect(matches).toEqual([{ plannedId: 1, activityId: 10, shiftDays: -1, manual: false, specificity: 1 }]);
  });

  it("does not shift future sessions, ignores skipped ones and honours manual links", () => {
    const { matches } = matchWorkouts(
      [p(1, "2026-10-30", "running", 45), p(2, "2026-10-27", "running", 45, { status: "skipped" }), p(3, "2026-10-28", "running", 90, { activityId: 12 })],
      [a(10, "2026-10-29", "running", 45), a(11, "2026-10-27", "running", 45), a(12, "2026-10-28", "hiking", 120)],
      "2026-10-29",
    );
    expect(matches).toEqual([{ plannedId: 3, activityId: 12, shiftDays: 0, manual: true, specificity: 0.6 }]);
  });

  it("rejects pairs more than three times off, and lets cross-training take any aerobic sport", () => {
    expect(matchWorkouts([p(1, "2026-10-27", "running", 90)], [a(10, "2026-10-27", "running", 20)], "2026-10-28").matches).toEqual([]);
    expect(matchWorkouts([p(1, "2026-10-27", "other", 60, { kind: "cross" })], [a(10, "2026-10-27", "cycling", 70)], "2026-10-28").matches).toHaveLength(1);
  });
});

// The week of 26 Oct 2026 as it really went: a 7-hour mountain hike on Saturday, nothing on Sunday.
describe("stand-ins", () => {
  const hike: MatchActivity = { ...a(20, "2026-10-31", "hiking", 443, 10), typeKey: "hiking", trainingLoad: 106, elevGainM: 1437, distanceM: 23_100 };
  const yoga: MatchActivity = { ...a(21, "2026-10-26", "mindbody", 35, 19), typeKey: "yoga", trainingLoad: 2 };

  it("lets the mountain hike stand in for the long run, not for the short swim next to it", () => {
    const { matches } = matchWorkouts(
      [
        p(1, "2026-10-31", "swimming", 15, { estLoad: 24 }),
        p(2, "2026-11-01", "running", 35, { kind: "long", estLoad: 84 }),
        p(3, "2026-11-01", "strength", 35, { kind: "strength", slot: 1, estLoad: 28 }),
      ],
      [hike],
      "2026-11-02",
    );
    expect(matches).toEqual([{ plannedId: 2, activityId: 20, shiftDays: -1, manual: false, specificity: 0.7 }]);
  });

  it("is more specific when the plan is a trail one", () => {
    const { matches } = matchWorkouts([p(2, "2026-10-31", "running", 35, { kind: "long", estLoad: 84 })], [hike], "2026-11-02", { trail: true });
    expect(matches[0].specificity).toBe(0.85);
  });

  it("matches yoga to mobility, never padel or an e-bike to a run", () => {
    const padel = { ...a(22, "2026-10-27", "racket", 86), typeKey: "paddelball", trainingLoad: 26 };
    const ebike = { ...a(23, "2026-10-28", "cycling", 120), typeKey: "e_bike_fitness", trainingLoad: 53 };
    const { matches, unplanned } = matchWorkouts(
      [p(1, "2026-10-26", "mindbody", 20, { kind: "mobility" }), p(2, "2026-10-27", "running", 30), p(3, "2026-10-28", "running", 30)],
      [yoga, padel, ebike],
      "2026-11-02",
    );
    expect(matches.map((m) => [m.plannedId, m.activityId])).toEqual([[1, 21]]);
    expect(unplanned).toEqual([22, 23]);
  });

  it("prefers the real thing a day off to a stand-in on the day", () => {
    const ride = { ...a(30, "2026-10-28", "cycling", 60), typeKey: "road_biking", trainingLoad: 60 };
    const run = a(31, "2026-10-27", "running", 40);
    const { matches } = matchWorkouts([p(1, "2026-10-28", "running", 40, { estLoad: 60 })], [ride, run], "2026-11-02");
    expect(matches.map((m) => m.activityId)).toEqual([31]);
  });

  it("never pairs an activity unlinked by hand, and floors a manual link to an unrelated sport", () => {
    const run = a(40, "2026-10-27", "running", 45);
    expect(matchWorkouts([p(1, "2026-10-27", "running", 45, { excludedActivityIds: [40] })], [run], "2026-11-02").matches).toEqual([]);
    const padel = { ...a(41, "2026-10-27", "racket", 90), typeKey: "paddelball" };
    expect(matchWorkouts([p(1, "2026-10-27", "running", 45, { activityId: 41 })], [padel], "2026-11-02").matches[0].specificity).toBe(0.5);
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
