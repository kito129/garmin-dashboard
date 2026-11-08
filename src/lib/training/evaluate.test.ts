import { describe, expect, it } from "vitest";
import { calibrate } from "./estimate";
import { type EvalActivity, type EvalWorkout, mergeTallies, planEvaluator, ratesOf } from "./evaluate";

// Plan 2 ("Toward PB Half Marathon") and what was really done, weeks of 26 Oct and 2 Nov 2026,
// copied from the production data. "Today" is Sunday 8 Nov.
const TODAY = "2026-11-08";
const min = (m: number) => m * 60;

let wid = 0;
const w = (
  date: string,
  sport: EvalWorkout["sport"],
  kind: string,
  minutes: number | null,
  intensity: EvalWorkout["intensity"] = "low",
  over: Partial<EvalWorkout> = {},
): EvalWorkout => ({
  id: ++wid,
  date,
  slot: 0,
  sport,
  kind,
  durationS: minutes === null ? null : min(minutes),
  activityId: null,
  status: "planned",
  intensity,
  ...over,
});

const act = (
  id: number,
  date: string,
  sport: EvalActivity["sport"],
  typeKey: string,
  minutes: number,
  load: number,
  over: Partial<EvalActivity> = {},
): EvalActivity => ({
  id,
  date,
  startUtc: Date.parse(`${date}T17:00:00Z`),
  sport,
  typeKey,
  seconds: min(minutes),
  trainingLoad: load,
  name: typeKey,
  ...over,
});

const zones = (...m: number[]) => m.map(min);

const workouts = (): EvalWorkout[] => {
  wid = 0;
  return [
    // Week of 26 Oct.
    w("2026-10-26", "mindbody", "mobility", 20), // 1
    w("2026-10-27", "running", "recovery", 30), // 2
    w("2026-10-27", "strength", "strength", 35, "moderate", { slot: 1 }), // 3
    w("2026-10-28", "mindbody", "mobility", 20), // 4
    w("2026-10-29", "swimming", "easy", 30), // 5
    w("2026-10-31", "swimming", "easy", 15), // 6
    w("2026-11-01", "running", "long", 35), // 7
    w("2026-11-01", "strength", "strength", 35, "moderate", { slot: 1 }), // 8
    // Week of 2 Nov.
    w("2026-11-02", "mindbody", "mobility", 20), // 9
    w("2026-11-03", "running", "hills", 30, "high"), // 10
    w("2026-11-03", "strength", "strength", 35, "moderate", { slot: 1 }), // 11
    w("2026-11-05", "swimming", "easy", 30), // 12
    w("2026-11-07", "running", "easy", 30), // 13
    w("2026-11-08", "running", "long", 40), // 14, today
    w("2026-11-08", "strength", "strength", 35, "moderate", { slot: 1 }), // 15
  ];
};

const activities: EvalActivity[] = [
  act(101, "2026-10-26", "mindbody", "yoga", 35, 2),
  act(102, "2026-10-27", "running", "running", 33, 94, {
    zoneS: zones(0, 2, 15, 15, 1),
    teLabel: "TEMPO",
    distanceM: 6000,
    elevGainM: 44,
  }),
  act(103, "2026-10-29", "swimming", "lap_swimming", 44, 117, {
    zoneS: zones(5, 14, 19, 5, 1),
    teLabel: "AEROBIC_BASE",
  }),
  act(104, "2026-10-31", "hiking", "hiking", 443, 106, {
    zoneS: zones(10, 134, 92, 5, 0),
    teLabel: "AEROBIC_BASE",
    distanceM: 23_100,
    elevGainM: 1437,
  }),
  act(105, "2026-11-02", "mindbody", "yoga", 30, 3),
  act(106, "2026-11-03", "running", "running", 33, 103, {
    zoneS: zones(0, 7, 4, 18, 4),
    teLabel: "TEMPO",
    distanceM: 6000,
    elevGainM: 43,
  }),
  act(107, "2026-11-05", "swimming", "lap_swimming", 43, 86, {
    zoneS: zones(3, 14, 25, 1, 0),
    teLabel: "AEROBIC_BASE",
  }),
  act(108, "2026-11-06", "running", "running", 40, 121, {
    zoneS: zones(0, 2, 13, 23, 0),
    teLabel: "TEMPO",
    distanceM: 7300,
    elevGainM: 44,
  }),
  act(109, "2026-11-07", "racket", "paddelball", 86, 26, { zoneS: zones(10, 51, 4, 0, 0), teLabel: "AEROBIC_BASE" }),
  act(110, "2026-11-07", "cycling", "e_bike_fitness", 123, 53, {
    zoneS: zones(5, 51, 41, 1, 0),
    teLabel: "AEROBIC_BASE",
    elevGainM: 1374,
  }),
];

const evaluator = (ws = workouts(), acts = activities) =>
  planEvaluator({ workouts: ws, activities: acts, calibration: calibrate([]), today: TODAY });

describe("planEvaluator on two real weeks", () => {
  it("lets the mountain hike stand in for the long run and yoga do the mobility (26 Oct)", () => {
    const ev = evaluator().week("2026-10-26");
    const byId = new Map(ev.outcomes.map((o) => [o.plannedId, o]));
    expect(byId.get(1)!.match?.activityId).toBe(101);
    expect(byId.get(7)!).toMatchObject({ substitute: true, match: { activityId: 104, specificity: 0.7 } });
    expect(byId.get(6)!.match).toBeNull(); // the 15' swim next to it stays missed
    expect(byId.get(5)!.match?.activityId).toBe(103);
    expect(ev.unplanned).toEqual([]);
    expect(ev.week.substituted).toBe(1);
  });

  it("scores the easy and hills runs done in zone 4 down, and counts padel and the e-bike as extras (2 Nov)", () => {
    const ev = evaluator().week("2026-11-02");
    const byId = new Map(ev.outcomes.map((o) => [o.plannedId, o]));
    const easy = byId.get(13)!; // done a day early, on Friday
    expect(easy.match).toMatchObject({ activityId: 108, shiftDays: -1 });
    expect(easy.execution!.score).toBeLessThan(75);
    expect(easy.execution!.notes.join(" ")).toMatch(/Meant easy/);
    const hills = byId.get(10)!;
    expect(hills.execution!.notes.join(" ")).toMatch(/Quality not reached/);
    expect(byId.get(14)!.due).toBe(false); // today's long run is not due yet
    expect(ev.unplanned.sort()).toEqual([109, 110]);
    expect(ev.week.extra.racket).toEqual({ sessions: 1, seconds: min(86), load: 26 });
    expect(ev.week.extra.cycling?.load).toBe(53);
  });

  it("keeps adherence, execution and load completion apart", () => {
    const ev = evaluator().week("2026-11-02");
    const r = ratesOf(ev.due);
    // Due: mobility, hills, strength, swim, easy run (Sunday's are today). Strength was not done.
    expect(ev.due.dueCount).toBe(5);
    expect(r.adherence).toBeCloseTo(4 / 5, 5);
    expect(r.execution).toBeGreaterThan(50);
    expect(r.execution).toBeLessThan(90);
    // Every activity counts toward the load, padel and e-bike included.
    expect(ev.due.actualLoad).toBe(3 + 103 + 86 + 121 + 26 + 53);
    expect(r.extraLoad).toBe(79);
    expect(r.loadCompletion).toBeCloseTo(ev.due.actualLoad / ev.due.plannedLoad, 5);
    // Most of the week's done time was not easy.
    expect(r.lowShare.actual!).toBeLessThan(0.6);
  });

  it("does not count time for a workout planned without a duration", () => {
    const ws = [w("2026-10-27", "running", "easy", null)];
    const ev = evaluator(ws, [act(201, "2026-10-27", "running", "running", 50, 80)]).week("2026-10-26");
    expect(ev.week.plannedS).toBe(0);
    expect(ev.week.doneS).toBe(0);
    expect(ev.week.done).toBe(1);
  });
});

describe("activities linked across weeks", () => {
  it("count once, in the week of the workout they were linked to", () => {
    const ws = [w("2026-11-01", "running", "long", 60, "low", { activityId: 301 })];
    const acts = [
      act(301, "2026-11-03", "running", "running", 62, 120),
      act(302, "2026-11-04", "running", "running", 30, 50),
    ];
    const ev = evaluator(ws, acts);
    const first = ev.week("2026-10-26");
    const second = ev.week("2026-11-02");
    expect(first.outcomes[0].match).toMatchObject({ activityId: 301, manual: true });
    expect(first.week.actualLoad).toBe(120);
    expect(second.week.actualLoad).toBe(50);
    expect(second.claimedElsewhere).toEqual([{ activityId: 301, weekStart: "2026-10-26" }]);
    expect(second.unplanned).toEqual([302]);
    expect(mergeTallies(first.week, second.week).actualLoad).toBe(170);
  });
});
