import { addDays, daysBetween } from "../dates";
import { periodStart } from "../metrics/load";
import type { Sport } from "../metrics/sport";
import type { FitnessSnapshot } from "./fitness";
import type { PlanInputs } from "./schemas";
import type { Intensity } from "./vdot";
import type { DraftWorkout } from "./validate";
import type { WorkoutSpec } from "./workout";

// ---- Skeleton -------------------------------------------------------------------------------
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

export type SkeletonWeek = {
  index: number; // 1-based
  weekStart: string;
  phase: Phase;
  cutback: boolean;
  raceWeek: boolean;
  targets: WeekTargets;
  gen: "pending" | "ai" | "template" | "manual";
  violations?: string[];
};

export type PlanSkeleton = { kind: GoalKind; goalSport: Sport | null; trail: boolean; weeks: SkeletonWeek[]; warnings: string[] };

// Minutes a week of the goal sport: where a plan starts at the least, and where it peaks.
type Profile = { minWeeks: number; startMin: number; peakMin: number; longPeakMin: number; taper: number[]; quality: Record<Phase, number> };

const PROFILES: Record<GoalKind, Profile> = {
  "10k": { minWeeks: 6, startMin: 120, peakMin: 240, longPeakMin: 85, taper: [0.6], quality: { base: 1, build: 2, peak: 2, taper: 1 } },
  half: { minWeeks: 8, startMin: 150, peakMin: 300, longPeakMin: 110, taper: [0.8, 0.55], quality: { base: 1, build: 2, peak: 2, taper: 1 } },
  marathon: { minWeeks: 12, startMin: 180, peakMin: 400, longPeakMin: 160, taper: [0.75, 0.6, 0.4], quality: { base: 1, build: 2, peak: 2, taper: 1 } },
  cycling: { minWeeks: 8, startMin: 180, peakMin: 480, longPeakMin: 240, taper: [0.7, 0.5], quality: { base: 1, build: 2, peak: 2, taper: 1 } },
  multisport: { minWeeks: 10, startMin: 120, peakMin: 240, longPeakMin: 120, taper: [0.7, 0.5], quality: { base: 1, build: 2, peak: 2, taper: 1 } },
  general: { minWeeks: 4, startMin: 90, peakMin: 150, longPeakMin: 90, taper: [], quality: { base: 1, build: 1, peak: 1, taper: 1 } },
};

export const TRAIL_CLIMB_PER_KM = 20; // m per km: from here a run goal is planned as a trail race
const GROWTH = 1.1; // at most +10% a week
const RAMP_FROM = 0.6; // a plan starts at least at 60% of the profile's starting volume
const CUTBACK = 0.75;
const CUTBACK_EVERY = 4;
const AVAILABILITY_USE = 0.9;
const LONG_START_MIN = 60;
const LONG_STEP_MIN = 10;
const LONG_SHARE_MAX = 0.4; // of the goal sport's week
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
  return [...Array(base).fill("base"), ...Array(build).fill("build"), ...Array(peak).fill("peak"), ...Array(Math.min(taper, weeks)).fill("taper")];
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

export function buildSkeleton({
  goal,
  startDate,
  endDate,
  inputs,
  fitness,
}: {
  goal: PlanGoal | null;
  startDate: string;
  endDate: string;
  inputs: PlanInputs;
  fitness: FitnessSnapshot;
}): PlanSkeleton {
  const { kind, trail } = goalKind(goal);
  const profile = PROFILES[kind];
  const goalSport: Sport | null = goal && goal.sport !== "multisport" ? goal.sport : kind === "general" ? "running" : null;
  const firstWeek = periodStart(startDate, "week");
  const count = Math.max(1, Math.floor(daysBetween(firstWeek, endDate) / 7) + 1);
  const taperWeeks = goal ? profile.taper.length : 0;
  const plan = phases(count, taperWeeks);
  const warnings: string[] = [];
  if (goal && count < profile.minWeeks) warnings.push(`${count} weeks is short for this goal (at least ${profile.minWeeks} recommended); the base phase is shortened.`);

  const availability = inputs.availability.reduce((a, b) => a + b, 0) * AVAILABILITY_USE;
  const fixedMin = inputs.fixed.reduce((sum, f) => sum + f.minutes, 0);
  const longestRecent = fitness.longestRun8w?.minutes ?? 0;
  let longPeak = profile.longPeakMin;
  if (goal?.targetTimeS) longPeak = Math.min(longPeak, (goal.targetTimeS / 60) * (kind === "cycling" ? 0.85 : 0.9));
  const peakMin = kind === "general" ? Math.max(profile.peakMin, (goalSport ? recentMinutes(fitness, goalSport) : 0) * 1.3) : profile.peakMin;

  // Supporting sports keep about their current time (or an hour a session), easing off in cut-back
  // and taper weeks. For a multisport goal they are the plan, and grow like a goal sport would.
  const supportBase = Object.fromEntries(
    inputs.support
      .filter((s) => s.sport !== goalSport)
      .map((s) => [s.sport, Math.max(recentMinutes(fitness, s.sport), s.sessionsPerWeek * SUPPORT_SESSION_MIN * (goalSport ? 0.75 : 1))]),
  );

  const weeks: SkeletonWeek[] = [];
  let main = goalSport ? Math.max(recentMinutes(fitness, goalSport), profile.startMin * RAMP_FROM) : 0;
  let lastFull = main;
  let peakMain = main;
  let supportGrowth = 1;
  let lastFullLong = 0;
  let peakLong = 0;
  let taperIndex = 0;

  plan.forEach((phase, i) => {
    const weekStart = addDays(firstWeek, i * 7);
    const raceWeek = Boolean(goal && goal.eventDate >= weekStart && goal.eventDate <= addDays(weekStart, 6));
    const cutback = phase !== "taper" && i > 0 && (i + 1) % CUTBACK_EVERY === 0;
    const taperFactor = phase === "taper" ? (profile.taper[taperIndex++] ?? 0.5) : 1;

    if (phase === "taper") main = peakMain * taperFactor;
    else if (cutback) main = lastFull * CUTBACK;
    else {
      if (i > 0) main = phase === "peak" ? lastFull : Math.min(peakMin, lastFull * GROWTH);
      lastFull = main;
      peakMain = Math.max(peakMain, main);
      if (!goalSport && i > 0 && phase !== "peak") supportGrowth = Math.min(2, supportGrowth * GROWTH);
    }
    const ease = phase === "taper" ? taperFactor : cutback ? CUTBACK : 1;

    const strengthSessions = inputs.strength === 0 ? 0 : phase === "base" || phase === "build" ? Math.min(2, inputs.strength) : 1;
    const strengthMin = phase === "taper" ? 20 : phase === "peak" ? 30 : 35;
    const mobilityMin = 20;
    let support = Object.fromEntries(Object.entries(supportBase).map(([sport, min]) => [sport, min * ease * (goalSport ? 1 : supportGrowth)]));
    const extras = fixedMin + strengthSessions * strengthMin + inputs.mobility * mobilityMin;

    // Over the time available: supporting sports give way first, then the goal sport.
    let over = main + extras + Object.values(support).reduce((a, b) => a + b, 0) - availability;
    if (availability > 0 && over > 0) {
      const supportSum = Object.values(support).reduce((a, b) => a + b, 0);
      const cut = Math.min(over, supportSum);
      if (supportSum > 0) support = Object.fromEntries(Object.entries(support).map(([sport, min]) => [sport, min * (1 - cut / supportSum)]));
      over -= cut;
      if (over > 0) main = Math.max(0, main - over);
    }

    // The long session grows from last full week's by at most 10 minutes, never past the goal's
    // cap or 40% of the goal sport's week. A week too small for a 30-minute long session has none.
    const cap = main * LONG_SHARE_MAX;
    let long: number;
    if (!goalSport || cap < 30) long = 0;
    else if (phase === "taper") long = Math.min(cap, peakLong * (raceWeek ? 0.5 : taperFactor));
    else if (cutback) long = Math.min(cap, lastFullLong * CUTBACK);
    else {
      const next = !lastFullLong ? Math.max(LONG_START_MIN, Math.min(longestRecent, longPeak)) : lastFullLong + LONG_STEP_MIN;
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
        quality: raceWeek && kind === "marathon" ? 0 : Math.max(0, profile.quality[phase] - (cutback ? 1 : 0)),
        strength: { sessions: strengthSessions, min: strengthMin },
        mobility: { sessions: inputs.mobility, min: mobilityMin },
        support: supportRounded,
        fixedMin,
      },
      gen: "pending",
    });
  });

  return { kind, goalSport, trail, weeks, warnings };
}

// ---- Templates ------------------------------------------------------------------------------
// Builds a sensible week from the skeleton without any AI: it is the fallback when the model
// fails, the "Generate from template" option, and the draft the AI is asked to improve.

export type TemplateContext = {
  inputs: PlanInputs;
  goal: PlanGoal | null;
  kind: GoalKind;
  goalSport: Sport | null;
  trail: boolean;
  raceTimeS: number | null; // expected race duration
  // Sessions already in the week that stay (yours, edited or fixed): planned around, not repeated.
  placed?: DraftWorkout[];
};

type Day = { index: number; date: string; available: number; used: number; hard: boolean; workouts: DraftWorkout[] };

const tplRound5 = (n: number) => Math.max(5, Math.round(n / 5) * 5);
const MIN_EASY = 20;

function quality(phase: SkeletonWeek["phase"], n: number, ctx: TemplateContext, goalMin: number, raceWeek: boolean): { title: string; spec: Omit<WorkoutSpec, "sport" | "min"> & { min?: number } } {
  const minutes = tplRound5(Math.min(65, Math.max(30, goalMin * 0.3)));
  const iMax = Math.max(12, goalMin * 0.08);
  const tMax = Math.max(20, goalMin * 0.1);
  const cycling = ctx.goalSport === "cycling";
  if (cycling) {
    const reps = phase === "base" ? 2 : 3;
    const each = phase === "taper" ? 6 : phase === "base" ? 10 : 15;
    return { title: `Threshold ${reps}×${each}'`, spec: { kind: "threshold", min: minutes, work: { reps, min: each, zone: phase === "peak" ? "Z4" : "Z3", recMin: 4 } } };
  }
  if (phase === "taper" || raceWeek) return { title: "Sharpener 4×2'", spec: { kind: "intervals", min: Math.min(minutes, 40), work: { reps: 4, min: 2, zone: ctx.trail ? "Z4" : "T", recMin: 2 } } };
  if (phase === "base") return { title: ctx.trail ? "Hills 8×1'" : "Hills 6×1'", spec: { kind: "hills", min: minutes, work: { reps: ctx.trail ? 8 : 6, min: 1, zone: "hills", recMin: 2 } } };
  // Build and peak: one threshold session and one faster or hill session.
  if (n === 0) {
    const each = Math.min(10, Math.floor(tMax / 3));
    if (ctx.kind === "marathon" && phase === "peak" && !ctx.trail) return { title: "Marathon pace 2×15'", spec: { kind: "tempo", min: minutes + 10, work: { reps: 2, min: 15, zone: "M", recMin: 3 } } };
    return { title: `Threshold 3×${each}'`, spec: { kind: "threshold", min: minutes, work: { reps: 3, min: each, zone: ctx.trail ? "Z4" : "T", recMin: 2 } } };
  }
  if (ctx.trail) return { title: "Hills 8×2'", spec: { kind: "hills", min: minutes, work: { reps: 8, min: 2, zone: "hills", recMin: 2 } } };
  const reps = Math.max(3, Math.min(6, Math.floor(iMax / 3)));
  return { title: `Intervals ${reps}×3'`, spec: { kind: "intervals", min: minutes, work: { reps, min: 3, zone: "I", recMin: 2 } } };
}

export function templateWeek(week: SkeletonWeek, ctx: TemplateContext): DraftWorkout[] {
  const { inputs, goal, goalSport } = ctx;
  const t = week.targets;
  const raceDate = goal && week.raceWeek ? goal.eventDate : null;
  const days: Day[] = inputs.availability.map((available, index) => ({ index, date: addDays(week.weekStart, index), available, used: 0, hard: false, workouts: [] }));
  const open = (d: Day) => d.available > 0 && (!raceDate || d.date < raceDate);
  const add = (d: Day, w: Omit<DraftWorkout, "date">, hard = false) => {
    d.workouts.push({ ...w, date: d.date });
    d.used += (w.durationS ?? 0) / 60;
    d.hard ||= hard;
  };
  const near = (d: Day) => days.filter((x) => Math.abs(x.index - d.index) === 1);
  const free = (d: Day) => d.available - d.used;

  const placed = ctx.placed ?? [];
  for (const p of placed) {
    const d = days[daysBetween(week.weekStart, p.date)];
    if (!d) continue;
    d.workouts.push(p);
    d.used += (p.durationS ?? 0) / 60;
    d.hard ||= p.intensity === "high" || p.kind === "long" || p.kind === "race";
  }

  // Commitments first, then the race.
  for (const f of inputs.fixed) {
    const d = days[f.day];
    if (raceDate && d.date > raceDate) continue;
    if (placed.some((p) => p.fixed && p.date === d.date && p.sport === f.sport)) continue;
    add(d, { sport: f.sport, kind: f.kind, title: f.title, durationS: f.minutes * 60, intensity: f.intensity, fixed: true }, f.intensity === "high");
  }
  if (raceDate && goalSport && !placed.some((p) => p.kind === "race")) {
    const d = days[daysBetween(week.weekStart, raceDate)];
    const raceMin = Math.round((ctx.raceTimeS ?? 3600) / 60);
    d.workouts.push({ date: d.date, sport: goalSport, kind: "race", title: goal!.name, durationS: raceMin * 60, intensity: "high", fixed: false, spec: { sport: goalSport, kind: "race", min: Math.min(600, raceMin) } });
    d.hard = true;
  }

  // A rest day: the first open day after the long-run day without a commitment.
  const restDay = [1, 2, 3, 4, 5, 6].map((k) => days[(inputs.longDay + k) % 7]).find((d) => open(d) && !d.workouts.length);

  const pickDay = (prefer: (d: Day) => number, need: number) =>
    days
      .filter((d) => open(d) && d !== restDay && free(d) >= need && !d.workouts.some((w) => w.sport === goalSport))
      .sort((a, b) => prefer(b) - prefer(a))[0];

  if (goalSport) {
    let left = t.goalMin - placed.filter((p) => p.sport === goalSport && p.kind !== "race").reduce((sum, p) => sum + (p.durationS ?? 0) / 60, 0);
    const minutes = (m: number) => Math.min(m, left);

    if (t.longMin > 0 && !placed.some((p) => p.sport === goalSport && p.kind === "long")) {
      const target = days[inputs.longDay];
      const d = open(target) && target !== restDay && free(target) >= t.longMin ? target : pickDay((x) => x.available - (x.hard ? 100 : 0), t.longMin);
      if (d) {
        const min = tplRound5(minutes(t.longMin));
        // In race week the "long" session is just the week's longest easy outing.
        const kind = week.raceWeek ? "easy" : "long";
        const title = week.raceWeek ? (goalSport === "running" ? "Easy run" : "Easy ride") : goalSport === "running" ? "Long run" : "Long ride";
        const description = t.longClimbM ? `On trails, with about ${t.longClimbM} m of climbing. Run the climbs at an easy effort.` : null;
        add(d, { sport: goalSport, kind, title, description, durationS: min * 60, intensity: "low", fixed: false, spec: { sport: goalSport, kind, min } }, !week.raceWeek);
        left -= min;
      }
    }

    // Quality sessions already in the week (yours or edited) count toward the target.
    const placedQuality = placed.filter((p) => p.sport === goalSport && p.spec?.work).length;
    for (let n = placedQuality; n < t.quality; n++) {
      const q = quality(week.phase, n, ctx, t.goalMin, week.raceWeek);
      const min = tplRound5(Math.min(q.spec.min ?? 50, Math.max(30, left)));
      // Away from other hard days, and not the day after a hard commitment such as padel.
      const d = pickDay(
        (x) => (near(x).some((y) => y.hard) ? -50 : 0) + (x.index > 0 && days[x.index - 1].hard ? -20 : 0) + (raceDate && daysBetween(x.date, raceDate) < 3 ? -100 : 0) - x.used,
        min,
      );
      const hardRunNextDoor = d && near(d).some((y) => y.workouts.some((w) => w.sport === goalSport && (w.kind === "long" || w.kind === "race" || w.intensity === "high")));
      if (!d || left < 25 || hardRunNextDoor) continue;
      add(d, { sport: goalSport, kind: q.spec.kind, title: q.title, durationS: min * 60, intensity: "high", fixed: false, spec: { ...q.spec, sport: goalSport, min } }, true);
      left -= min;
    }

    // The day before a race gets at most a short shake-out.
    const eve = raceDate ? days.find((d) => d.date === addDays(raceDate, -1)) : undefined;
    if (eve && open(eve) && !eve.workouts.some((w) => w.sport === goalSport) && left >= 15) {
      add(eve, { sport: goalSport, kind: "easy", title: "Shake-out with strides", durationS: 20 * 60, intensity: "low", fixed: false, spec: { sport: goalSport, kind: "easy", min: 20 } });
      left -= 20;
    }

    // Easy sessions share what is left, at least 20 minutes each.
    const easyDays = days.filter((d) => open(d) && d !== restDay && d !== eve && !d.workouts.some((w) => w.sport === goalSport) && free(d) >= MIN_EASY);
    const count = Math.min(easyDays.length, Math.floor(left / MIN_EASY), Math.max(1, Math.round(left / 45)));
    const chosen = easyDays.sort((a, b) => Number(days[(a.index + 6) % 7].hard) - Number(days[(b.index + 6) % 7].hard) || b.available - a.available).slice(0, count);
    chosen.sort((a, b) => a.index - b.index);
    chosen.forEach((d, i) => {
      const min = tplRound5(Math.min(free(d), i === chosen.length - 1 ? left : left / (chosen.length - i)));
      if (min < MIN_EASY) return;
      add(d, { sport: goalSport, kind: "easy", title: goalSport === "running" ? "Easy run" : "Easy ride", durationS: min * 60, intensity: "low", fixed: false, spec: { sport: goalSport, kind: "easy", min } });
      left -= min;
    });

    // Too little left for another easy session: lengthen the warm-up of a quality session instead.
    if (left >= 5) {
      const host = days.flatMap((d) => d.workouts.map((w) => ({ d, w }))).find(({ d, w }) => w.sport === goalSport && w.spec?.work && free(d) >= left);
      if (host?.w.spec) {
        const min = tplRound5(host.w.spec.min + left);
        host.d.used += min - host.w.spec.min;
        host.w.spec = { ...host.w.spec, min };
        host.w.durationS = min * 60;
      }
    }
  }

  // Supporting sports on days without the goal sport where possible.
  for (const s of inputs.support) {
    const total = t.support[s.sport] ?? 0;
    if (total < 20) continue;
    const each = tplRound5(total / s.sessionsPerWeek);
    for (let n = 0; n < s.sessionsPerWeek; n++) {
      const d = days
        .filter((x) => open(x) && x !== restDay && (!raceDate || x.date < addDays(raceDate, -1)) && free(x) >= each && !x.workouts.some((w) => w.sport === s.sport))
        .sort((a, b) => Number(a.workouts.length > 0) - Number(b.workouts.length > 0) || Number(a.hard) - Number(b.hard) || free(b) - free(a))[0];
      if (!d) break;
      add(d, { sport: s.sport, kind: s.sport === "other" ? "cross" : "easy", title: s.sport === "cycling" ? "Easy ride" : s.sport === "swimming" ? "Easy swim" : s.sport === "hiking" ? "Hike" : "Cross-training", durationS: each * 60, intensity: "low", fixed: false, spec: { sport: s.sport, kind: s.sport === "other" ? "cross" : "easy", min: each } });
    }
  }

  // Strength on hard days (keep easy days easy), never in the last three days before a race.
  const strengthDays = days
    .filter((d) => open(d) && d !== restDay && free(d) >= t.strength.min && !d.workouts.some((w) => w.sport === "strength") && (!raceDate || daysBetween(d.date, raceDate) > 3))
    .sort((a, b) => Number(b.hard) - Number(a.hard) || free(b) - free(a));
  for (const d of strengthDays.slice(0, t.strength.sessions)) {
    const description = ctx.trail ? "Include eccentric work for the descents: step-downs, slow lunges, single-leg squats." : null;
    add(d, { sport: "strength", kind: "strength", title: "Strength", description, durationS: t.strength.min * 60, intensity: "moderate" as Intensity, fixed: false, spec: { sport: "strength", kind: "strength", min: t.strength.min } });
  }

  // Mobility on easy days, the rest day included (20 easy minutes keep it a rest day).
  const mobilityDays = days.filter((d) => d.available > 0 && !d.hard && free(d) >= t.mobility.min && (!raceDate || d.date <= raceDate)).sort((a, b) => a.workouts.length - b.workouts.length);
  for (const d of mobilityDays.slice(0, t.mobility.sessions)) {
    add(d, { sport: "mindbody", kind: "mobility", title: "Mobility", durationS: t.mobility.min * 60, intensity: "low", fixed: false, spec: { sport: "mindbody", kind: "mobility", min: t.mobility.min } });
  }

  return days.flatMap((d) => d.workouts).filter((w) => !placed.includes(w));
}
