import { addDays, daysBetween } from "../dates";
import { periodStart } from "../metrics/load";
import type { Sport } from "../metrics/sport";
import type { FitnessSnapshot } from "./fitness";
import { type ModelId, type PlanParams, resolveParams } from "./plan-params";
import type { PlanInputs } from "../contract/plans";

// The deterministic frame of a generated plan: phases, weekly time per sport, the long session and
// how many quality sessions each week gets. Templates and the AI fill the weeks within it.

export type Phase = "base" | "build" | "peak" | "taper";
export const PHASE_LABEL: Record<Phase, string> = { base: "Base", build: "Build", peak: "Peak", taper: "Taper" };
export type GoalKind = "10k" | "half" | "marathon" | "cycling" | "multisport" | "general";

export type PlanGoal = {
  name: string;
  sport: Sport | "multisport";
  eventDate: string;
  distanceM: number | null;
  elevGainM: number | null;
  targetTimeS: number | null;
  priority: "A" | "B" | "C";
};

export type WeekTargets = {
  totalMin: number;
  goalMin: number; // the goal sport (running for a run goal), long session included
  longMin: number;
  longClimbM: number | null; // trail mode: climbing to include in the long run
  quality: number;
  strength: { sessions: number; min: number };
  mobility: { sessions: number; min: number };
  support: Partial<Record<Sport, number>>; // minutes per supporting sport
  fixedMin: number;
};

// The race a week of a season builds toward (training/season.ts): the next one counts.
export type WeekGoal = {
  goalId: number | null;
  name: string;
  eventDate: string;
  kind: GoalKind;
  trail: boolean;
  sport: Sport | null;
};

export type SkeletonWeek = {
  index: number; // 1-based
  weekStart: string;
  phase: Phase;
  cutback: boolean;
  raceWeek: boolean;
  // A week of easy running after a race, before the next build starts.
  recovery?: boolean;
  // Set in a season: the race this week works toward. A single-goal plan has none.
  goal?: WeekGoal;
  // The training model the week was built with (plan-params.ts); absent means classic.
  model?: ModelId;
  // The AI coach's one sentence on the week's focus.
  note?: string;
  targets: WeekTargets;
  gen: "pending" | "ai" | "template" | "manual";
  violations?: string[];
};

export type PlanSkeleton = {
  kind: GoalKind;
  goalSport: Sport | null;
  trail: boolean;
  weeks: SkeletonWeek[];
  warnings: string[];
};

// Minutes a week of the goal sport: where a plan starts at the least, and where it peaks.
type Profile = {
  minWeeks: number;
  startMin: number;
  peakMin: number;
  longPeakMin: number;
  taper: number[];
  quality: Record<Phase, number>;
};

const PROFILES: Record<GoalKind, Profile> = {
  "10k": {
    minWeeks: 6,
    startMin: 120,
    peakMin: 240,
    longPeakMin: 85,
    taper: [0.6],
    quality: { base: 1, build: 2, peak: 2, taper: 1 },
  },
  half: {
    minWeeks: 8,
    startMin: 150,
    peakMin: 300,
    longPeakMin: 110,
    taper: [0.8, 0.55],
    quality: { base: 1, build: 2, peak: 2, taper: 1 },
  },
  marathon: {
    minWeeks: 12,
    startMin: 180,
    peakMin: 400,
    longPeakMin: 160,
    taper: [0.75, 0.6, 0.4],
    quality: { base: 1, build: 2, peak: 2, taper: 1 },
  },
  cycling: {
    minWeeks: 8,
    startMin: 180,
    peakMin: 480,
    longPeakMin: 240,
    taper: [0.7, 0.5],
    quality: { base: 1, build: 2, peak: 2, taper: 1 },
  },
  multisport: {
    minWeeks: 10,
    startMin: 120,
    peakMin: 240,
    longPeakMin: 120,
    taper: [0.7, 0.5],
    quality: { base: 1, build: 2, peak: 2, taper: 1 },
  },
  general: {
    minWeeks: 4,
    startMin: 90,
    peakMin: 150,
    longPeakMin: 90,
    taper: [],
    quality: { base: 1, build: 1, peak: 1, taper: 1 },
  },
};

export const TRAIL_CLIMB_PER_KM = 20; // m per km: from here a run goal is planned as a trail race
const RAMP_FROM = 0.6; // a plan starts at least at 60% of the profile's starting volume
const AVAILABILITY_USE = 0.9;
const LONG_START_MIN = 60;
const SUPPORT_SESSION_MIN = 60;

export function goalKind(goal: PlanGoal | null): { kind: GoalKind; trail: boolean } {
  if (!goal) return { kind: "general", trail: false };
  if (goal.sport === "multisport") return { kind: "multisport", trail: false };
  if (goal.sport === "cycling") return { kind: "cycling", trail: false };
  if (goal.sport !== "running" || !goal.distanceM) return { kind: "general", trail: false };
  const km = goal.distanceM / 1000;
  const climb = goal.elevGainM ?? 0;
  const trail = climb / km >= TRAIL_CLIMB_PER_KM;
  // On trails, 100 m of climbing costs about as much as a flat kilometre.
  const effortKm = trail ? km + climb / 100 : km;
  return { kind: effortKm <= 12 ? "10k" : effortKm <= 25 ? "half" : "marathon", trail };
}

function phases(weeks: number, taper: number): Phase[] {
  const rest = Math.max(0, weeks - taper);
  const base = Math.round(rest * 0.4);
  const build = Math.round(rest * 0.4);
  const peak = rest - base - build;
  return [
    ...Array(base).fill("base"),
    ...Array(build).fill("build"),
    ...Array(peak).fill("peak"),
    ...Array(Math.min(taper, weeks)).fill("taper"),
  ];
}

// Recent weekly minutes of one sport (e-bike excluded), steadied by the 8-week average.
function recentMinutes(fitness: FitnessSnapshot, sport: Sport): number {
  const v = fitness.volume.find((x) => x.sport === sport);
  if (!v) return 0;
  const four = v.weeks4.hoursPerWeek * 60;
  const eight = v.weeks8.hoursPerWeek * 60;
  return eight > 0 ? Math.min(Math.max(four, eight * 0.8), eight * 1.1) : four;
}

const round5 = (n: number) => Math.round(n / 5) * 5;

// Where a segment of a season starts when it follows another one: weekly minutes of the goal sport and
// the long session, instead of what the recent weeks say.
export type Carry = { mainMin: number; longMin: number };

export function buildSkeleton({
  goal,
  startDate,
  endDate,
  inputs,
  fitness,
  carry,
  model = "classic",
  params = resolveParams(model),
}: {
  goal: PlanGoal | null;
  startDate: string;
  endDate: string;
  inputs: PlanInputs;
  fitness: FitnessSnapshot;
  carry?: Carry;
  model?: ModelId;
  params?: PlanParams;
}): PlanSkeleton {
  const { kind, trail } = goalKind(goal);
  const profile = PROFILES[kind];
  const goalSport: Sport | null =
    goal && goal.sport !== "multisport" ? goal.sport : kind === "general" ? "running" : null;
  const firstWeek = periodStart(startDate, "week");
  const count = Math.max(1, Math.floor(daysBetween(firstWeek, endDate) / 7) + 1);
  const taperWeeks = goal ? profile.taper.length : 0;
  const plan = phases(count, taperWeeks);
  const warnings: string[] = [];
  if (goal && count < profile.minWeeks)
    warnings.push(
      `${count} weeks is short for this goal (at least ${profile.minWeeks} recommended); the base phase is shortened.`,
    );

  const availability = inputs.availability.reduce((a, b) => a + b, 0) * AVAILABILITY_USE;
  const fixedMin = inputs.fixed.reduce((sum, f) => sum + f.minutes, 0);
  const longestRecent = fitness.longestRun8w?.minutes ?? 0;
  let longPeak = profile.longPeakMin;
  if (goal?.targetTimeS) longPeak = Math.min(longPeak, (goal.targetTimeS / 60) * (kind === "cycling" ? 0.85 : 0.9));
  const peakMin =
    kind === "general"
      ? Math.max(profile.peakMin, (goalSport ? recentMinutes(fitness, goalSport) : 0) * 1.3)
      : profile.peakMin;

  // Supporting sports keep about their current time (or an hour a session), easing off in cut-back
  // and taper weeks. For a multisport goal they are the plan, and grow like a goal sport would.
  const supportBase = Object.fromEntries(
    inputs.support
      .filter((s) => s.sport !== goalSport)
      .map((s) => [
        s.sport,
        Math.max(recentMinutes(fitness, s.sport), s.sessionsPerWeek * SUPPORT_SESSION_MIN * (goalSport ? 0.75 : 1)),
      ]),
  );

  const weeks: SkeletonWeek[] = [];
  let main = goalSport
    ? Math.max(carry?.mainMin ?? recentMinutes(fitness, goalSport), profile.startMin * RAMP_FROM)
    : 0;
  let lastFull = main;
  let peakMain = main;
  let supportGrowth = 1;
  let lastFullLong = carry ? Math.max(0, carry.longMin) : 0;
  let peakLong = 0;
  let taperIndex = 0;

  plan.forEach((phase, i) => {
    const weekStart = addDays(firstWeek, i * 7);
    const raceWeek = Boolean(goal && goal.eventDate >= weekStart && goal.eventDate <= addDays(weekStart, 6));
    const cutback = phase !== "taper" && i > 0 && (i + 1) % params.cutbackEvery === 0;
    const taperFactor = phase === "taper" ? (profile.taper[taperIndex++] ?? 0.5) : 1;

    if (phase === "taper") main = peakMain * taperFactor;
    else if (cutback) main = lastFull * params.cutback;
    else {
      if (i > 0) main = phase === "peak" ? lastFull : Math.min(peakMin, lastFull * params.growth);
      lastFull = main;
      peakMain = Math.max(peakMain, main);
      if (!goalSport && i > 0 && phase !== "peak") supportGrowth = Math.min(2, supportGrowth * params.growth);
    }
    const ease = phase === "taper" ? taperFactor : cutback ? params.cutback : 1;

    const strengthSessions =
      inputs.strength === 0 ? 0 : phase === "base" || phase === "build" ? Math.min(2, inputs.strength) : 1;
    const strengthMin = phase === "taper" ? 20 : phase === "peak" ? 30 : 35;
    const mobilityMin = 20;
    let support = Object.fromEntries(
      Object.entries(supportBase).map(([sport, min]) => [sport, min * ease * (goalSport ? 1 : supportGrowth)]),
    );
    const extras = fixedMin + strengthSessions * strengthMin + inputs.mobility * mobilityMin;

    // Over the time available: supporting sports give way first, then the goal sport.
    let over = main + extras + Object.values(support).reduce((a, b) => a + b, 0) - availability;
    if (availability > 0 && over > 0) {
      const supportSum = Object.values(support).reduce((a, b) => a + b, 0);
      const cut = Math.min(over, supportSum);
      if (supportSum > 0)
        support = Object.fromEntries(
          Object.entries(support).map(([sport, min]) => [sport, min * (1 - cut / supportSum)]),
        );
      over -= cut;
      if (over > 0) main = Math.max(0, main - over);
    }

    // The long session grows from last full week's by at most 10 minutes, never past the goal's
    // cap or 40% of the goal sport's week. A week too small for a 30-minute long session has none.
    const cap = main * params.longShareMax;
    let long: number;
    if (!goalSport || cap < 30) long = 0;
    else if (phase === "taper") long = Math.min(cap, peakLong * (raceWeek ? 0.5 : taperFactor));
    else if (cutback) long = Math.min(cap, lastFullLong * params.cutback);
    else {
      const next = !lastFullLong
        ? Math.max(LONG_START_MIN, Math.min(longestRecent, longPeak))
        : lastFullLong + params.longStepMin;
      long = Math.min(next, longPeak, cap);
      lastFullLong = long;
      peakLong = Math.max(peakLong, long);
    }

    const supportRounded = Object.fromEntries(Object.entries(support).map(([sport, min]) => [sport, round5(min)]));
    weeks.push({
      index: i + 1,
      weekStart,
      phase,
      cutback,
      raceWeek,
      targets: {
        totalMin: round5(main + extras + Object.values(support).reduce((a, b) => a + b, 0)),
        goalMin: round5(main),
        longMin: round5(long),
        // Trail: climbing in the long run ramps from 30% to 80% of the race's, easing off in the taper.
        longClimbM:
          trail && goal?.elevGainM && !raceWeek
            ? Math.round(goal.elevGainM * Math.min(0.8, 0.3 + (0.5 * i) / Math.max(1, count - taperWeeks)) * ease)
            : null,
        quality:
          raceWeek && kind === "marathon"
            ? 0
            : Math.max(0, (params.quality ?? profile.quality)[phase] - (cutback ? 1 : 0)),
        strength: { sessions: strengthSessions, min: strengthMin },
        mobility: { sessions: inputs.mobility, min: mobilityMin },
        support: supportRounded,
        fixedMin,
      },
      gen: "pending",
      ...(model !== "classic" ? { model } : {}),
    });
  });

  return { kind, goalSport, trail, weeks, warnings };
}
