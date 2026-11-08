import { describe, expect, it } from "vitest";
import type { FitnessSnapshot } from "./fitness";
import type { PlanInputs } from "../contract/plans";
import { buildSkeleton, goalKind, type PlanGoal } from "./skeleton";
import { templateWeek } from "./templates";
import { validateWeek } from "./validate";

const week = (hours: number) => ({ hoursPerWeek: hours, kmPerWeek: 0, sessionsPerWeek: 2, loadPerWeek: 0 });
const fitness = {
  asOf: "2026-10-24",
  vdot: null,
  predictions: [],
  paces: null,
  zones: null,
  volume: [
    { sport: "running", weeks4: week(2), weeks8: week(2) },
    { sport: "cycling", weeks4: week(1.5), weeks8: week(1.5) },
  ],
  longestRun8w: { activityId: 1, date: "2026-10-10", km: 14, minutes: 80 },
  load: null,
  hrv: null,
  restingHr: null,
  daysSinceLastRun: 2,
  longestRunGap90d: 5,
} as unknown as FitnessSnapshot;

const padel = (day: number) => ({
  day,
  sport: "racket" as const,
  kind: "match",
  title: "Padel",
  minutes: 90,
  intensity: "high" as const,
});
const athlete: PlanInputs = {
  availability: [60, 120, 60, 90, 60, 150, 180],
  longDay: 6,
  support: [{ sport: "cycling", sessionsPerWeek: 1 }],
  strength: 2,
  mobility: 1,
  fixed: [padel(1), padel(5)],
  constraints: "",
};

const goals: Record<string, PlanGoal | null> = {
  trail: {
    name: "Sgamelaa",
    sport: "running",
    eventDate: "2027-08-29",
    distanceM: 25_500,
    elevGainM: 550,
    targetTimeS: null,
    priority: "A",
  },
  marathon: {
    name: "Marathon",
    sport: "running",
    eventDate: "2027-08-29",
    distanceM: 42_195,
    elevGainM: 80,
    targetTimeS: 4 * 3600,
    priority: "A",
  },
  "10k": {
    name: "10K",
    sport: "running",
    eventDate: "2027-08-29",
    distanceM: 10_000,
    elevGainM: 20,
    targetTimeS: 50 * 60,
    priority: "A",
  },
  cycling: {
    name: "Gran fondo",
    sport: "cycling",
    eventDate: "2027-08-29",
    distanceM: 120_000,
    elevGainM: 1800,
    targetTimeS: 5 * 3600,
    priority: "A",
  },
  none: null,
};

function generate(goal: PlanGoal | null, inputs: PlanInputs) {
  const sk = buildSkeleton({ goal, startDate: "2027-04-05", endDate: "2027-08-29", inputs, fitness });
  const { kind, trail } = goalKind(goal);
  let previousLong: number | null = null;
  let peakLong = 0;
  return sk.weeks.map((w) => {
    const workouts = templateWeek(w, {
      inputs,
      goal,
      kind,
      goalSport: sk.goalSport,
      trail,
      raceTimeS: goal?.targetTimeS ?? 3 * 3600,
    });
    const long = Math.max(0, ...workouts.filter((x) => x.kind === "long").map((x) => (x.durationS ?? 0) / 60));
    const result = validateWeek(workouts, {
      week: w,
      inputs,
      goalSport: sk.goalSport,
      previousLongMin: w.cutback || w.phase === "taper" ? null : previousLong,
      peakLongMin: peakLong || null,
      race: goal ? { date: goal.eventDate, priority: goal.priority } : null,
    });
    if (long && !w.cutback && w.phase !== "taper") previousLong = long;
    peakLong = Math.max(peakLong, long);
    return { week: w, workouts, ...result };
  });
}

describe("templateWeek", () => {
  for (const [name, goal] of Object.entries(goals)) {
    it(`builds every week of a ${name} plan without breaking a rule`, () => {
      const weeks = generate(goal, athlete);
      const broken = weeks.filter((w) => w.errors.length).map((w) => `week ${w.week.index}: ${w.errors.join(" | ")}`);
      expect(broken).toEqual([]);
    });
  }

  it("keeps padel where it is, puts the long run on the chosen day and the race on race day", () => {
    const weeks = generate(goals.trail, athlete);
    const full = weeks[8].workouts;
    expect(full.filter((w) => w.fixed).map((w) => [w.date, w.title])).toEqual([
      ["2027-06-01", "Padel"],
      ["2027-06-05", "Padel"],
    ]);
    expect(full.find((w) => w.kind === "long")).toMatchObject({ date: "2027-06-06" });
    expect(full.find((w) => w.kind === "long")).toMatchObject({
      title: "Long run",
      description: expect.stringMatching(/m of climbing/),
    });
    const race = weeks.at(-1)!.workouts.find((w) => w.kind === "race");
    expect(race).toMatchObject({ date: "2027-08-29", title: "Sgamelaa" });
    expect(weeks.at(-1)!.workouts.every((w) => w.date <= "2027-08-29")).toBe(true);
  });

  it("uses hills instead of intervals on trails", () => {
    const weeks = generate(goals.trail, athlete);
    const kinds = new Set(weeks.flatMap((w) => w.workouts.map((x) => x.kind)));
    expect(kinds.has("hills")).toBe(true);
    expect(
      kinds.has("intervals") &&
        weeks.some((w) => w.workouts.some((x) => x.kind === "intervals" && x.spec?.work?.zone === "I")),
    ).toBe(false);
  });

  it("caps every run while recovering from an injury and still breaks no rule", () => {
    const { kind, trail } = goalKind(goals.trail);
    const sk = buildSkeleton({
      goal: goals.trail,
      startDate: "2027-04-05",
      endDate: "2027-08-29",
      inputs: athlete,
      fitness,
    });
    const weekDrafts = sk.weeks.map((w) =>
      templateWeek(w, {
        inputs: athlete,
        goal: goals.trail,
        kind,
        goalSport: sk.goalSport,
        trail,
        raceTimeS: 3 * 3600,
        injuryRunCapMin: 50,
      }),
    );
    const runs = weekDrafts.flatMap((d) => d.filter((x) => x.sport === "running" && x.kind !== "race" && !x.fixed));
    expect(runs.length).toBeGreaterThan(0);
    expect(Math.max(...runs.map((x) => (x.durationS ?? 0) / 60))).toBe(50);
  });

  it("puts hard sessions on the usual track days and swims on the pool days, and says where", () => {
    // Tuesday and Thursday are the track days; Monday and Thursday the pool days. Padel is dropped
    // so the days are free.
    const prefs: PlanInputs = {
      ...athlete,
      fixed: [],
      support: [{ sport: "swimming", sessionsPerWeek: 2 }],
      availability: [75, 90, 60, 150, 60, 150, 180],
      preferences: {
        qualityDays: [1, 3],
        qualityPlace: "Domodossola",
        supportDays: { swimming: [0, 3] },
        supportPlace: {},
      },
    };
    const weeks = generate(goals["10k"], prefs);
    const build = weeks.filter((w) => w.week.phase === "build" && !w.week.cutback);
    const quality = build.flatMap((w) => w.workouts.filter((x) => x.sport === "running" && x.spec?.work));
    expect(quality.length).toBeGreaterThan(0);
    for (const q of quality) expect([1, 3]).toContain((new Date(`${q.date}T12:00:00Z`).getUTCDay() + 6) % 7);
    expect(quality.filter((q) => q.kind !== "hills").every((q) => q.description?.includes("Domodossola"))).toBe(true);
    const swims = build.flatMap((w) => w.workouts.filter((x) => x.sport === "swimming"));
    expect(swims.length).toBeGreaterThan(0);
    for (const sw of swims)
      expect([0, 3], `${sw.date} ${sw.durationS}`).toContain((new Date(`${sw.date}T12:00:00Z`).getUTCDay() + 6) % 7);
  });

  it("writes the hard sessions of the training model", () => {
    const { kind, trail } = goalKind(goals["10k"]);
    const sk = buildSkeleton({
      goal: goals["10k"],
      startDate: "2027-04-05",
      endDate: "2027-08-29",
      inputs: athlete,
      fitness,
    });
    const kinds = (qualityStyle: "threshold" | "hills" | "intervals") =>
      new Set(
        sk.weeks
          .filter((w) => w.phase === "build")
          .flatMap((w) =>
            templateWeek(w, {
              inputs: athlete,
              goal: goals["10k"],
              kind,
              goalSport: sk.goalSport,
              trail,
              raceTimeS: 3000,
              qualityStyle,
            })
              .filter((x) => x.spec?.work)
              .map((x) => x.kind),
          ),
      );
    expect([...kinds("threshold")]).toEqual(["threshold"]);
    expect([...kinds("hills")]).toEqual(["hills"]);
    expect([...kinds("intervals")]).toEqual(["intervals"]);
  });

  it("gives a sub-threshold session room for its warm-up, even in a small week", () => {
    const { kind, trail } = goalKind(goals["10k"]);
    const sk = buildSkeleton({
      goal: goals["10k"],
      startDate: "2027-04-05",
      endDate: "2027-08-29",
      inputs: athlete,
      fitness,
    });
    const sessions = sk.weeks.flatMap((w) =>
      templateWeek(
        { ...w, targets: { ...w.targets, goalMin: 90, quality: 1 } },
        {
          inputs: athlete,
          goal: goals["10k"],
          kind,
          goalSport: sk.goalSport,
          trail,
          raceTimeS: 3000,
          qualityStyle: "threshold",
        },
      ).filter((x) => x.kind === "threshold"),
    );
    expect(sessions.length).toBeGreaterThan(0);
    for (const x of sessions) {
      expect(x.spec!.min).toBeGreaterThanOrEqual(x.spec!.work!.reps * 6 + (x.spec!.work!.reps - 1) + 15);
      expect(x.title).toBe(`Sub-threshold ${x.spec!.work!.reps}×6'`);
    }
  });
});
