import { describe, expect, it } from "vitest";
import { type Calibration, calibrate } from "./estimate";
import { type EvalActivity, type EvalWorkout, planEvaluator } from "./evaluate";
import { phaseBands, summarizePlan as summarize, weekIndexAt, type PlanSummaryInput } from "./plan-summary";
import type { PlanSkeleton, SkeletonWeek } from "./skeleton";

const workout = (id: number, date: string, over: Partial<EvalWorkout> = {}): EvalWorkout => ({
  id,
  date,
  slot: 0,
  sport: "running",
  kind: "easy",
  durationS: 3600,
  activityId: null,
  status: "planned",
  intensity: "low",
  ...over,
});

const activity = (id: number, date: string, seconds: number, over: Partial<EvalActivity> = {}): EvalActivity => ({
  id,
  date,
  startUtc: Date.parse(`${date}T07:00:00Z`),
  sport: "running",
  seconds,
  trainingLoad: 50,
  ...over,
});

const week = (index: number, weekStart: string, over: Partial<SkeletonWeek> = {}): SkeletonWeek => ({
  index,
  weekStart,
  phase: "base",
  cutback: false,
  raceWeek: false,
  targets: {
    totalMin: 300,
    goalMin: 300,
    longMin: 90,
    longClimbM: null,
    quality: 1,
    strength: { sessions: 0, min: 0 },
    mobility: { sessions: 0, min: 0 },
    support: {},
    fixedMin: 0,
  },
  gen: "template",
  ...over,
});

const skeleton = (weeks: SkeletonWeek[], goalSport: PlanSkeleton["goalSport"] = "running"): PlanSkeleton => ({
  kind: "half",
  goalSport,
  trail: false,
  weeks,
  warnings: [],
});

type TestInput = Omit<PlanSummaryInput, "evaluator" | "workouts"> & {
  workouts: EvalWorkout[];
  activities: EvalActivity[];
  calibration: Calibration;
  today: string;
};

// The plan summary over an evaluator built from the test's workouts and activities.
const summarizePlan = (input: TestInput) =>
  summarize({
    ...input,
    evaluator: planEvaluator({
      workouts: input.workouts,
      activities: input.activities,
      calibration: input.calibration,
      today: input.today,
    }),
  });

// Three weeks from Monday 26 Oct 2026; "today" is Tuesday 3 Nov, in the second week.
const base = (over: Partial<TestInput> = {}): TestInput => ({
  startDate: "2026-10-26",
  endDate: "2026-11-15",
  skeleton: null,
  raceDate: null,
  workouts: [],
  activities: [],
  calibration: calibrate([]),
  today: "2026-11-03",
  ...over,
});

const populated = () =>
  base({
    workouts: [
      workout(1, "2026-10-27"), // past, no activity: missed
      workout(2, "2026-10-29", { durationS: 2700, intensity: "high", kind: "intervals" }), // done
      workout(5, "2026-10-28", { status: "skipped" }),
      workout(3, "2026-11-03"), // today, not done yet
      workout(4, "2026-11-07", { durationS: 5400, kind: "long" }),
      workout(6, "2026-11-04", { durationS: null }),
    ],
    activities: [activity(1, "2026-10-29", 2400)],
  });

describe("summarizePlan", () => {
  it("has a row for every week, empty ones included, and the weeks add up to the totals", () => {
    const { weeks, totals } = summarizePlan(populated());
    expect(weeks.map((w) => w.weekStart)).toEqual(["2026-10-26", "2026-11-02", "2026-11-09"]);
    expect(weeks.map((w) => w.index)).toEqual([1, 2, 3]);
    expect(weeks.map((w) => w.plannedS)).toEqual([6300, 9000, 0]);
    expect(weeks.map((w) => w.sessions)).toEqual([2, 3, 0]);
    expect(totals.plannedS).toBe(15_300);
    expect(totals.sessions).toBe(5);
    expect(totals.plannedLoad).toBe(weeks.reduce((sum, w) => sum + w.plannedLoad, 0));
  });

  it("leaves skipped workouts out and counts one without a duration as a session of no time", () => {
    const { weeks } = summarizePlan(populated());
    expect(weeks[0].sessions).toBe(2); // the skipped one is not there
    expect(weeks[1].sessions).toBe(3);
    expect(weeks[1].plannedS).toBe(3600 + 5400);
  });

  it("extends the week axis to workouts outside the plan dates instead of dropping them", () => {
    const input = populated();
    input.workouts.push(workout(7, "2026-11-18"), workout(8, "2026-10-21"));
    const { weeks, totals } = summarizePlan(input);
    expect(weeks.map((w) => w.weekStart)).toEqual([
      "2026-10-19",
      "2026-10-26",
      "2026-11-02",
      "2026-11-09",
      "2026-11-16",
    ]);
    expect(weeks.reduce((sum, w) => sum + w.plannedS, 0)).toBe(totals.plannedS);
    expect(totals.sessions).toBe(7);
  });

  it("splits planned time by intensity and the buckets add up", () => {
    const { weeks } = summarizePlan(populated());
    expect(weeks[0].intensityS).toEqual({ low: 3600, moderate: 0, high: 2700 });
    for (const w of weeks) expect(w.intensityS.low + w.intensityS.moderate + w.intensityS.high).toBe(w.plannedS);
  });

  it("reports what was done in a week, capped at what was planned", () => {
    const { weeks } = summarizePlan(populated());
    expect(weeks[0].doneS).toBe(2400);
    expect(weeks[1].doneS).toBe(0);
  });

  describe("skeleton", () => {
    const sk = skeleton([
      week(1, "2026-10-26"),
      week(2, "2026-11-02", { phase: "build", cutback: true }),
      week(3, "2026-11-09", { phase: "taper", raceWeek: true }),
    ]);

    it("joins phase, cutback and target by week start", () => {
      const { weeks } = summarizePlan({ ...populated(), skeleton: sk });
      expect(weeks.map((w) => w.phase)).toEqual(["base", "build", "taper"]);
      expect(weeks.map((w) => w.cutback)).toEqual([false, true, false]);
      expect(weeks[0].targetS).toBe(300 * 60);
    });

    it("has no phase or target for a manual plan or a week the skeleton does not cover", () => {
      expect(summarizePlan(populated()).weeks.every((w) => w.phase === null && w.targetS === null)).toBe(true);
      const partial = summarizePlan({
        ...populated(),
        skeleton: skeleton([week(1, "2026-10-26"), week(2, "2026-11-02")]),
      });
      expect(partial.weeks[2].phase).toBeNull();
      expect(partial.weeks[2].targetS).toBeNull();
    });

    it("ignores a skeleton week that falls off the axis", () => {
      const { weeks } = summarizePlan({
        ...populated(),
        skeleton: skeleton([week(1, "2026-10-26"), week(9, "2027-01-04")]),
      });
      expect(weeks).toHaveLength(3);
    });

    it("marks the race week from the goal's date, or from the skeleton without one", () => {
      expect(summarizePlan({ ...populated(), raceDate: "2026-11-14" }).weeks.map((w) => w.raceWeek)).toEqual([
        false,
        false,
        true,
      ]);
      expect(summarizePlan({ ...populated(), skeleton: sk }).weeks.map((w) => w.raceWeek)).toEqual([
        false,
        false,
        true,
      ]);
      // A goal that moved wins over a stale skeleton.
      expect(
        summarizePlan({ ...populated(), skeleton: sk, raceDate: "2026-11-05" }).weeks.map((w) => w.raceWeek),
      ).toEqual([false, true, false]);
    });
  });

  describe("totals", () => {
    it("takes the first peak week and averages over the weeks with something planned", () => {
      const { totals } = summarizePlan(populated());
      expect(totals.plannedWeeks).toBe(2);
      expect(totals.weeklyAvgS).toBe(7650);
      expect(totals.peakWeek).toEqual({ weekStart: "2026-11-02", index: 2, seconds: 9000 });
    });

    it("gives the earliest week on a tie", () => {
      const { totals } = summarizePlan(base({ workouts: [workout(1, "2026-11-10"), workout(2, "2026-10-27")] }));
      expect(totals.peakWeek?.weekStart).toBe("2026-10-26");
    });

    it("is empty and safe for a plan with nothing in it", () => {
      const { totals } = summarizePlan(base());
      expect(totals).toMatchObject({
        plannedWeeks: 0,
        plannedS: 0,
        sessions: 0,
        weeklyAvgS: 0,
        peakWeek: null,
        longPeak: null,
      });
      expect(totals.toDate).toMatchObject({
        plannedS: 0,
        doneS: 0,
        volume: null,
        adherence: null,
        execution: null,
        keySessions: { done: 0, total: 0 },
      });
    });

    it("finds the longest long session, within the goal sport when the plan has one", () => {
      const input = populated();
      input.workouts.push(workout(9, "2026-11-08", { kind: "long", sport: "cycling", durationS: 9000 }));
      expect(summarizePlan(input).totals.longPeak).toEqual({ seconds: 9000, date: "2026-11-08", sport: "cycling" });
      const run = summarizePlan({ ...input, skeleton: skeleton([week(1, "2026-10-26")], "running") });
      expect(run.totals.longPeak).toEqual({ seconds: 5400, date: "2026-11-07", sport: "running" });
    });

    it("ignores a skipped long session", () => {
      const { totals } = summarizePlan(
        base({ workouts: [workout(1, "2026-11-07", { kind: "long", status: "skipped" })] }),
      );
      expect(totals.longPeak).toBeNull();
    });
  });

  describe("so far", () => {
    it("measures against the work that is due: past, or already done", () => {
      const { totals } = summarizePlan(populated());
      // Due: Tuesday's missed run (3600) and Thursday's matched intervals (2700). Today's run and
      // everything after it are not due yet.
      expect(totals.toDate.plannedS).toBe(6300);
      expect(totals.toDate.doneS).toBe(2400);
      expect(totals.toDate.volume).toBeCloseTo(2400 / 6300);
      expect(totals.toDate.keySessions).toEqual({ done: 1, total: 1 });
    });

    it("counts a session linked by hand ahead of its day as due", () => {
      const { totals } = summarizePlan(
        base({
          workouts: [workout(1, "2026-11-06", { activityId: 1 })],
          activities: [activity(1, "2026-11-03", 3500)],
        }),
      );
      expect(totals.toDate.plannedS).toBe(3600);
      expect(totals.toDate.doneS).toBe(3500);
    });

    it("has no compliance before anything is due", () => {
      const { totals } = summarizePlan({ ...populated(), activities: [], today: "2026-10-20" });
      expect(totals.toDate.plannedS).toBe(0);
      expect(totals.toDate.volume).toBeNull();
    });

    it("treats the whole plan as due once it is over", () => {
      const { totals } = summarizePlan({ ...populated(), today: "2026-12-01" });
      expect(totals.toDate.plannedS).toBe(totals.plannedS);
    });
  });
});

describe("phaseBands", () => {
  it("groups consecutive weeks of one phase", () => {
    expect(phaseBands([{ phase: "base" }, { phase: "base" }, { phase: "build" }, { phase: "taper" }])).toEqual([
      { phase: "base", first: 0, last: 1 },
      { phase: "build", first: 2, last: 2 },
      { phase: "taper", first: 3, last: 3 },
    ]);
  });

  it("breaks a band at a week without a phase and starts a new one when a phase recurs", () => {
    expect(phaseBands([{ phase: "base" }, { phase: null }, { phase: "base" }])).toEqual([
      { phase: "base", first: 0, last: 0 },
      { phase: "base", first: 2, last: 2 },
    ]);
    expect(phaseBands([{ phase: null }])).toEqual([]);
    expect(phaseBands([])).toEqual([]);
  });
});

describe("weekIndexAt", () => {
  const weeks = [{ weekStart: "2026-10-26" }, { weekStart: "2026-11-02" }];

  it("finds the week holding a date, Sunday included", () => {
    expect(weekIndexAt(weeks, "2026-10-26")).toBe(0);
    expect(weekIndexAt(weeks, "2026-11-01")).toBe(0);
    expect(weekIndexAt(weeks, "2026-11-02")).toBe(1);
  });

  it("is null outside the plan", () => {
    expect(weekIndexAt(weeks, "2026-10-25")).toBeNull();
    expect(weekIndexAt(weeks, "2026-11-09")).toBeNull();
    expect(weekIndexAt([], "2026-11-09")).toBeNull();
  });
});
