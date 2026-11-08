import { describe, expect, it } from "vitest";
import type { FitnessSnapshot } from "./fitness";
import { resolveParams } from "./plan-params";
import type { PlanInputs } from "./plan-schemas";
import { buildSkeleton, goalKind, type PlanGoal } from "./skeleton";

const week = (hours: number) => ({ hoursPerWeek: hours, kmPerWeek: 0, sessionsPerWeek: 2, loadPerWeek: 0 });
const fitness = (hours = 5, longest = 70) =>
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

const marathon: PlanGoal = {
  name: "Marathon",
  sport: "running",
  eventDate: "2027-03-28",
  distanceM: 42_195,
  elevGainM: 100,
  targetTimeS: null,
  priority: "A",
};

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
  const sk = buildSkeleton({
    goal: marathon,
    startDate: "2026-12-07",
    endDate: "2027-03-28",
    inputs: inputs(),
    fitness: fitness(),
  });

  it("splits the weeks into base, build, peak and a three-week taper ending in race week", () => {
    expect(sk.weeks).toHaveLength(16);
    const count = (phase: string) => sk.weeks.filter((w) => w.phase === phase).length;
    expect([count("base"), count("build"), count("peak"), count("taper")]).toEqual([5, 5, 3, 3]);
    expect(sk.weeks.at(-1)).toMatchObject({ phase: "taper", raceWeek: true, weekStart: "2027-03-22" });
    expect(sk.weeks.filter((w) => w.phase === "taper")).toHaveLength(3);
  });

  it("grows weekly time at most 10%, cuts back every fourth week and tapers", () => {
    const totals = sk.weeks.map((w) => w.targets.totalMin);
    for (let i = 1; i < 12; i++)
      if (!sk.weeks[i].cutback && !sk.weeks[i - 1].cutback)
        expect(totals[i]).toBeLessThanOrEqual(Math.round(totals[i - 1] * 1.1) + 5);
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
      inputs: inputs({
        support: [{ sport: "cycling", sessionsPerWeek: 1 }],
        fixed: [{ day: 1, sport: "racket", kind: "match", title: "Padel", minutes: 90, intensity: "high" }],
      }),
      fitness: fitness(7),
    });
    const w = multi.weeks[6];
    expect(w.targets.fixedMin).toBe(90);
    expect(w.targets.support.cycling).toBeGreaterThan(0);
    expect(w.targets.goalMin).toBeGreaterThan(w.targets.support.cycling!);
  });

  it("warns when the plan is shorter than the goal needs, and plans the climbing on trails", () => {
    const short = buildSkeleton({
      goal: marathon,
      startDate: "2027-02-01",
      endDate: "2027-03-28",
      inputs: inputs(),
      fitness: fitness(),
    });
    expect(short.warnings[0]).toMatch(/short/);
    const trail = buildSkeleton({
      goal: { ...marathon, distanceM: 25_500, elevGainM: 550 },
      startDate: "2026-12-07",
      endDate: "2027-03-28",
      inputs: inputs(),
      fitness: fitness(),
    });
    expect(trail.trail).toBe(true);
    expect(trail.weeks[0].targets.longClimbM).toBeGreaterThan(0);
    expect(trail.weeks[10].targets.longClimbM).toBeGreaterThan(trail.weeks[0].targets.longClimbM!);
  });
});

describe("training models", () => {
  const half: PlanGoal = { ...marathon, name: "Half", distanceM: 21_100 };
  const build = (model: Parameters<typeof resolveParams>[0]) =>
    buildSkeleton({
      goal: half,
      startDate: "2026-11-09",
      endDate: "2027-03-28",
      inputs: inputs(),
      fitness: fitness(3, 60),
      model,
      params: resolveParams(model),
    });

  it("keeps the return-to-running model free of quality until the peak, with an easier week every third", () => {
    const weeks = build("return").weeks;
    expect(weeks.filter((w) => w.phase === "base" || w.phase === "build").every((w) => w.targets.quality === 0)).toBe(
      true,
    );
    expect(
      weeks
        .filter((w) => w.cutback)
        .map((w) => w.index)
        .slice(0, 2),
    ).toEqual([3, 6]);
    expect(weeks.every((w) => w.model === "return")).toBe(true);
  });

  it("grows more slowly with the return model than with the classic one", () => {
    const peak = (model: Parameters<typeof resolveParams>[0]) =>
      Math.max(
        ...build(model)
          .weeks.slice(0, 8)
          .map((w) => w.targets.goalMin),
      );
    expect(peak("return")).toBeLessThan(peak("classic"));
  });

  it("asks a sub-threshold build for three quality sessions", () => {
    const weeks = build("threshold").weeks;
    expect(Math.max(...weeks.filter((w) => w.phase === "build").map((w) => w.targets.quality))).toBe(3);
    expect(weeks.find((w) => w.model)?.model).toBe("threshold");
  });

  it("leaves the classic model's weeks untagged, as before", () => {
    expect(build("classic").weeks.some((w) => w.model)).toBe(false);
  });
});
