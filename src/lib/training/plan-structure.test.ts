import { describe, expect, it } from "vitest";
import type { FitnessSnapshot } from "./fitness";
import type { PlanInputs } from "./schemas";
import { buildSkeleton, goalKind, type PlanGoal, templateWeek } from "./plan-structure";
import { validateWeek } from "./validate";

const week = (hours: number) => ({ hoursPerWeek: hours, kmPerWeek: 0, sessionsPerWeek: 2, loadPerWeek: 0 });

// ---- Skeleton tests -------------------------------------------------------------------------

const makeFitness = (hours = 5, longest = 70) =>
  ({
    asOf: "2026-10-24",
    vdot: null,
    predictions: [],
    paces: null,
    zones: null,
    volume: [{ sport: "running", weeks4: week(hours), weeks8: week(hours) }],
    longestRun8w: { activityId: 1, date: "2026-10-10", km: 12, minutes: longest },
    load: null,
    hrv: null,
    restingHr: null,
    daysSinceLastRun: 2,
    longestRunGap90d: 5,
  }) as FitnessSnapshot;

const inputs = (extra: Partial<PlanInputs> = {}): PlanInputs => ({
  availability: [60, 90, 60, 90, 60, 120, 180],
  longDay: 6,
  support: [],
  strength: 2,
  mobility: 0,
  fixed: [],
  constraints: "",
  ...extra,
});

const marathon: PlanGoal = { name: "Marathon", sport: "running", eventDate: "2027-03-28", distanceM: 42_195, elevGainM: 100, targetTimeS: null, priority: "A" };

describe("goalKind", () => {
  it("plans road goals by distance and steep ones as trail races by effort", () => {
    expect(goalKind({ ...marathon, distanceM: 10_000 })).toEqual({ kind: "10k", trail: false });
    expect(goalKind({ ...marathon, distanceM: 21_097 })).toEqual({ kind: "half", trail: false });
    expect(goalKind(marathon)).toEqual({ kind: "marathon", trail: false });
    // Sgamelaa: 25.5 km with 550 m of climbing is 31 "effort km", a marathon-like build.
    expect(goalKind({ ...marathon, distanceM: 25_500, elevGainM: 550 })).toEqual({ kind: "marathon", trail: true });
    expect(goalKind(null)).toEqual({ kind: "general", trail: false });
  });
});

describe("buildSkeleton", () => {
  const sk = buildSkeleton({ goal: marathon, startDate: "2026-12-07", endDate: "2027-03-28", inputs: inputs(), fitness: makeFitness() });

  it("splits the weeks into base, build, peak and a three-week taper ending in race week", () => {
    expect(sk.weeks).toHaveLength(16);
    const count = (phase: string) => sk.weeks.filter((w) => w.phase === phase).length;
    expect([count("base"), count("build"), count("peak"), count("taper")]).toEqual([5, 5, 3, 3]);
    expect(sk.weeks.at(-1)).toMatchObject({ phase: "taper", raceWeek: true, weekStart: "2027-03-22" });
    expect(sk.weeks.filter((w) => w.phase === "taper")).toHaveLength(3);
  });

  it("grows weekly time at most 10%, cuts back every fourth week and tapers", () => {
    const totals = sk.weeks.map((w) => w.targets.totalMin);
    for (let i = 1; i < 12; i++) if (!sk.weeks[i].cutback && !sk.weeks[i - 1].cutback) expect(totals[i]).toBeLessThanOrEqual(Math.round(totals[i - 1] * 1.1) + 5);
    expect(sk.weeks[3].cutback).toBe(true);
    expect(totals[3]).toBeLessThan(totals[2]);
    expect(totals[15]).toBeLessThan(totals[12]);
    expect(Math.max(...totals)).toBeLessThanOrEqual(Math.round(660 * 0.9) + 5); // availability cap
  });

  it("lengthens the long run step by step up to the goal's cap", () => {
    const full = sk.weeks.filter((w) => !w.cutback && w.phase !== "taper");
    const longs = full.map((w) => w.targets.longMin);
    for (const w of full) expect(w.targets.longMin).toBeLessThanOrEqual(w.targets.goalMin * 0.4 + 5);
    for (let i = 1; i < longs.length; i++) expect(longs[i] - longs[i - 1]).toBeLessThanOrEqual(15);
    expect(Math.max(...longs)).toBeLessThanOrEqual(170);
  });

  it("splits time between the goal sport and supporting sports and keeps fixed sessions", () => {
    const multi = buildSkeleton({
      goal: marathon,
      startDate: "2026-12-07",
      endDate: "2027-03-28",
      inputs: inputs({ support: [{ sport: "cycling", sessionsPerWeek: 1 }], fixed: [{ day: 1, sport: "racket", kind: "match", title: "Padel", minutes: 90, intensity: "high" }] }),
      fitness: makeFitness(7),
    });
    const w = multi.weeks[6];
    expect(w.targets.fixedMin).toBe(90);
    expect(w.targets.support.cycling).toBeGreaterThan(0);
    expect(w.targets.goalMin).toBeGreaterThan(w.targets.support.cycling!);
  });

  it("warns when the plan is shorter than the goal needs, and plans the climbing on trails", () => {
    const short = buildSkeleton({ goal: marathon, startDate: "2027-02-01", endDate: "2027-03-28", inputs: inputs(), fitness: makeFitness() });
    expect(short.warnings[0]).toMatch(/short/);
    const trail = buildSkeleton({ goal: { ...marathon, distanceM: 25_500, elevGainM: 550 }, startDate: "2026-12-07", endDate: "2027-03-28", inputs: inputs(), fitness: makeFitness() });
    expect(trail.trail).toBe(true);
    expect(trail.weeks[0].targets.longClimbM).toBeGreaterThan(0);
    expect(trail.weeks[10].targets.longClimbM).toBeGreaterThan(trail.weeks[0].targets.longClimbM!);
  });
});

// ---- Template tests -------------------------------------------------------------------------

const tplFitness = {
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

const padel = (day: number) => ({ day, sport: "racket" as const, kind: "match", title: "Padel", minutes: 90, intensity: "high" as const });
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
  trail: { name: "Sgamelaa", sport: "running", eventDate: "2027-08-29", distanceM: 25_500, elevGainM: 550, targetTimeS: null, priority: "A" },
  marathon: { name: "Marathon", sport: "running", eventDate: "2027-08-29", distanceM: 42_195, elevGainM: 80, targetTimeS: 4 * 3600, priority: "A" },
  "10k": { name: "10K", sport: "running", eventDate: "2027-08-29", distanceM: 10_000, elevGainM: 20, targetTimeS: 50 * 60, priority: "A" },
  cycling: { name: "Gran fondo", sport: "cycling", eventDate: "2027-08-29", distanceM: 120_000, elevGainM: 1800, targetTimeS: 5 * 3600, priority: "A" },
  none: null,
};

function generate(goal: PlanGoal | null, tplInputs: PlanInputs) {
  const sk = buildSkeleton({ goal, startDate: "2027-04-05", endDate: "2027-08-29", inputs: tplInputs, fitness: tplFitness });
  const { kind, trail } = goalKind(goal);
  let previousLong: number | null = null;
  let peakLong = 0;
  return sk.weeks.map((w) => {
    const workouts = templateWeek(w, { inputs: tplInputs, goal, kind, goalSport: sk.goalSport, trail, raceTimeS: goal?.targetTimeS ?? 3 * 3600 });
    const long = Math.max(0, ...workouts.filter((x) => x.kind === "long").map((x) => (x.durationS ?? 0) / 60));
    const result = validateWeek(workouts, {
      week: w,
      inputs: tplInputs,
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
    expect(full.find((w) => w.kind === "long")).toMatchObject({ title: "Long run", description: expect.stringMatching(/m of climbing/) });
    const race = weeks.at(-1)!.workouts.find((w) => w.kind === "race");
    expect(race).toMatchObject({ date: "2027-08-29", title: "Sgamelaa" });
    expect(weeks.at(-1)!.workouts.every((w) => w.date <= "2027-08-29")).toBe(true);
  });

  it("uses hills instead of intervals on trails", () => {
    const weeks = generate(goals.trail, athlete);
    const kinds = new Set(weeks.flatMap((w) => w.workouts.map((x) => x.kind)));
    expect(kinds.has("hills")).toBe(true);
    expect(kinds.has("intervals") && weeks.some((w) => w.workouts.some((x) => x.kind === "intervals" && x.spec?.work?.zone === "I"))).toBe(false);
  });
});
