import { addDays } from "../dates";
import { periodStart } from "../metrics/load";
import type { Sport } from "../metrics/sport";
import { isKeySession, type WorkoutState, workoutState } from "./compliance";
import { type Calibration, estimateLoad, type Intensity } from "./estimate";
import { type ExecActivity, type Execution, scoreExecution } from "./execution";
import { addSplits, emptySplit, intensityDistribution, lowShare, type Split, TARGET_LOW_SHARE } from "./intensity";
import { isSameSport, type Match, type MatchActivity, type MatchPlanned, matchWorkouts } from "./match";
import type { WorkoutSpec } from "./workout";

// How a plan went, week by week. The one place that matches planned workouts to activities,
// scores them and adds them up: the Week tab, the plan overview, the weekly AI review and the chat
// tools all read it, so their numbers always agree.
//
// Each activity belongs to exactly one week: the week of a workout it was linked to by hand, else
// its own. So a run linked to last week's long run counts there, and only there.
//
// The numbers are kept as additive tallies; rates are derived from them, so a plan's totals are
// the merged weekly tallies and a load-weighted mean stays exact across weeks.

export type EvalActivity = MatchActivity & ExecActivity;
export type EvalWorkout = MatchPlanned & {
  intensity: Intensity;
  distanceM?: number | null;
  spec?: WorkoutSpec | null;
  fixed?: boolean;
};

export type Outcome = {
  plannedId: number;
  state: WorkoutState;
  // Done by an activity of another sport (a hike for the long run).
  substitute: boolean;
  match: Omit<Match, "plannedId"> | null;
  execution: Execution | null;
  estLoad: number | null;
  // Counts toward the rates: dated before today, or already done.
  due: boolean;
};

type SportTotals = { sessions: number; seconds: number; load: number };

export type Tally = {
  // Planned workouts (skipped ones left out).
  sessions: number;
  plannedS: number;
  plannedLoad: number;
  // Matched time, capped at what was planned.
  doneS: number;
  // Training load of every activity of the week, planned or not: padel, yoga, e-bike included.
  actualLoad: number;
  // Workouts due so far (dated before today, or already done), and how they went.
  dueCount: number;
  done: number;
  substituted: number;
  partial: number;
  missed: number;
  // Key sessions among the workouts counted (all of the week, or those due).
  keyDue: number;
  keyDone: number;
  // Execution scores weighted by planned load.
  scoreSum: number;
  scoreWeight: number;
  // Activities that matched no workout, by sport: what they added on top of the plan.
  extra: Partial<Record<Sport, SportTotals>>;
  bySport: Partial<Record<Sport, { plannedS: number; actualS: number }>>;
  intensityPlanned: Split;
  intensityActual: Split;
  // Activity time with no heart rate or label to tell its intensity.
  unratedS: number;
};

export type Rates = {
  // Sessions turned up for: done, stood in for or partly done.
  attended: number;
  // Of those due.
  adherence: number | null;
  // How well they were done, 0-100.
  execution: number | null;
  // Done time against planned time.
  volume: number | null;
  // All training load against the planned load.
  loadCompletion: number | null;
  keySessions: { done: number; total: number };
  extraLoad: number;
  lowShare: { planned: number | null; actual: number | null; target: number };
};

export type TallyWithRates = Tally & Rates;

export const emptyTally = (): Tally => ({
  sessions: 0,
  plannedS: 0,
  plannedLoad: 0,
  doneS: 0,
  actualLoad: 0,
  dueCount: 0,
  done: 0,
  substituted: 0,
  partial: 0,
  missed: 0,
  keyDue: 0,
  keyDone: 0,
  scoreSum: 0,
  scoreWeight: 0,
  extra: {},
  bySport: {},
  intensityPlanned: emptySplit(),
  intensityActual: emptySplit(),
  unratedS: 0,
});

const NUMERIC = [
  "sessions",
  "plannedS",
  "plannedLoad",
  "doneS",
  "actualLoad",
  "dueCount",
  "done",
  "substituted",
  "partial",
  "missed",
  "keyDue",
  "keyDone",
  "scoreSum",
  "scoreWeight",
  "unratedS",
] as const;

export function mergeTallies(a: Tally, b: Tally): Tally {
  const out = emptyTally();
  for (const key of NUMERIC) out[key] = a[key] + b[key];
  for (const t of [a, b]) {
    for (const [sport, v] of Object.entries(t.extra) as [Sport, SportTotals][]) {
      const e = (out.extra[sport] ??= { sessions: 0, seconds: 0, load: 0 });
      e.sessions += v.sessions;
      e.seconds += v.seconds;
      e.load += v.load;
    }
    for (const [sport, v] of Object.entries(t.bySport) as [Sport, { plannedS: number; actualS: number }][]) {
      const e = (out.bySport[sport] ??= { plannedS: 0, actualS: 0 });
      e.plannedS += v.plannedS;
      e.actualS += v.actualS;
    }
  }
  out.intensityPlanned = addSplits(a.intensityPlanned, b.intensityPlanned);
  out.intensityActual = addSplits(a.intensityActual, b.intensityActual);
  return out;
}

const ratio = (a: number, b: number) => (b > 0 ? a / b : null);

export function ratesOf(t: Tally, target = TARGET_LOW_SHARE): Rates {
  return {
    attended: t.done + t.substituted + t.partial,
    adherence: ratio(t.done + t.substituted + t.partial, t.dueCount),
    execution: t.scoreWeight > 0 ? Math.round(t.scoreSum / t.scoreWeight) : null,
    volume: ratio(t.doneS, t.plannedS),
    loadCompletion: ratio(t.actualLoad, t.plannedLoad),
    keySessions: { done: t.keyDone, total: t.keyDue },
    extraLoad: Math.round(Object.values(t.extra).reduce((sum, e) => sum + e.load, 0)),
    lowShare: { planned: lowShare(t.intensityPlanned), actual: lowShare(t.intensityActual), target },
  };
}

export const withRates = (t: Tally, lowShareTarget?: number): TallyWithRates => ({
  ...t,
  ...ratesOf(t, lowShareTarget),
});

export type WeekEvaluation = {
  weekStart: string;
  outcomes: Outcome[];
  // Activities of the week that matched no workout.
  unplanned: number[];
  // Activities dated in this week that count toward another one (linked to a workout there).
  claimedElsewhere: { activityId: number; weekStart: string }[];
  // The activities this week counts.
  pool: EvalActivity[];
  // Every workout of the week; and only those due, for "so far" numbers.
  week: Tally;
  due: Tally;
};

// What a week asks that the workouts alone do not say. The season tranche will set these per
// segment (a trail race ahead, the climbing asked of the long run).
export type EvalHints = { trail?: boolean; longClimbM?: number | null };

export type EvaluatorInput = {
  workouts: EvalWorkout[];
  activities: EvalActivity[];
  calibration: Calibration;
  today: string;
  hints?: (weekStart: string) => EvalHints;
};

export type PlanEvaluator = { week(weekStart: string): WeekEvaluation; activity(id: number): EvalActivity | undefined };

export const weekOf = (date: string) => periodStart(date, "week");
// Weight of a workout planned without a duration, for the execution mean only.
const DEFAULT_WEIGHT_S = 30 * 60;

export function planEvaluator(input: EvaluatorInput): PlanEvaluator {
  const { calibration, today } = input;
  const byId = new Map(input.activities.map((a) => [a.id, a]));

  // Which week each activity counts in.
  const home = new Map<number, string>();
  const ordered = [...input.workouts].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  for (const w of ordered)
    if (w.status === "planned" && w.activityId && byId.has(w.activityId) && !home.has(w.activityId))
      home.set(w.activityId, weekOf(w.date));
  const homeOf = (a: EvalActivity) => home.get(a.id) ?? weekOf(a.date);
  const poolByWeek = Map.groupBy(input.activities, homeOf);
  const workoutsByWeek = Map.groupBy(input.workouts, (w) => weekOf(w.date));
  const cache = new Map<string, WeekEvaluation>();

  const evaluate = (weekStart: string): WeekEvaluation => {
    const hints = input.hints?.(weekStart) ?? {};
    const pool = poolByWeek.get(weekStart) ?? [];
    const workouts = (workoutsByWeek.get(weekStart) ?? []).map((w) => ({
      ...w,
      estLoad: w.durationS ? estimateLoad(w.sport, w.intensity, w.durationS, calibration) : null,
    }));
    const { matches, unplanned } = matchWorkouts(workouts, pool, today, { trail: hints.trail });
    const matchOf = new Map(matches.map((m) => [m.plannedId, m]));
    // The long session of the week carries its climbing target.
    const longId = hints.longClimbM
      ? workouts.filter((w) => w.kind === "long").sort((a, b) => (b.durationS ?? 0) - (a.durationS ?? 0))[0]?.id
      : undefined;

    const outcomes = workouts.map((w): Outcome => {
      const m = matchOf.get(w.id);
      const a = m ? byId.get(m.activityId)! : null;
      const execution =
        m && a ? scoreExecution({ ...w, climbM: w.id === longId ? hints.longClimbM : null }, a, m.specificity) : null;
      return {
        plannedId: w.id,
        state: workoutState(w, execution?.ratio, Boolean(m), today),
        substitute: Boolean(a && !isSameSport(w, a)),
        match: m
          ? { activityId: m.activityId, shiftDays: m.shiftDays, manual: m.manual, specificity: m.specificity }
          : null,
        execution,
        estLoad: w.estLoad,
        due: w.status === "planned" && (w.date < today || Boolean(m)),
      };
    });

    const tally = (only: (o: Outcome) => boolean): Tally => {
      const t = emptyTally();
      const counted = workouts
        .map((w, i) => ({ w, o: outcomes[i] }))
        .filter(({ w, o }) => w.status === "planned" && only(o));
      for (const { w, o } of counted) {
        const s = w.durationS ?? 0;
        t.sessions++;
        t.plannedS += s;
        t.plannedLoad += w.estLoad ?? 0;
        (t.bySport[w.sport] ??= { plannedS: 0, actualS: 0 }).plannedS += s;
        if (o.execution) t.doneS += s * Math.min(1, o.execution.ratio ?? 1);
        if (o.due) {
          t.dueCount++;
          if (o.match && o.substitute) t.substituted++;
          else if (o.state === "partial") t.partial++;
          else if (o.match) t.done++;
          else t.missed++;
        }
        if (isKeySession(w)) {
          t.keyDue++;
          if (o.match) t.keyDone++;
        }
        if (o.execution) {
          const weight = w.estLoad ?? estimateLoad(w.sport, w.intensity, DEFAULT_WEIGHT_S, calibration);
          t.scoreSum += o.execution.score * weight;
          t.scoreWeight += weight;
        }
      }
      t.plannedLoad = Math.round(t.plannedLoad);
      t.intensityPlanned = intensityDistribution(counted.map(({ w }) => ({ ...w, seconds: w.durationS }))).split;

      // Every activity the week counts, planned or not.
      for (const a of pool) {
        t.actualLoad += a.trainingLoad ?? 0;
        (t.bySport[a.sport] ??= { plannedS: 0, actualS: 0 }).actualS += a.seconds ?? 0;
        if (unplanned.includes(a.id)) {
          const e = (t.extra[a.sport] ??= { sessions: 0, seconds: 0, load: 0 });
          e.sessions++;
          e.seconds += a.seconds ?? 0;
          e.load += a.trainingLoad ?? 0;
        }
      }
      t.actualLoad = Math.round(t.actualLoad);
      const actual = intensityDistribution(
        pool.map((a) => ({ sport: a.sport, kind: "", seconds: a.seconds, zoneS: a.zoneS, teLabel: a.teLabel })),
      );
      t.intensityActual = actual.split;
      t.unratedS = actual.unratedS;
      return t;
    };

    const inWeek = (date: string) => date >= weekStart && date <= addDays(weekStart, 6);
    return {
      weekStart,
      outcomes,
      unplanned,
      claimedElsewhere: input.activities
        .filter((a) => inWeek(a.date) && homeOf(a) !== weekStart)
        .map((a) => ({ activityId: a.id, weekStart: homeOf(a) })),
      pool,
      week: tally(() => true),
      due: tally((o) => o.due),
    };
  };

  return {
    week(weekStart) {
      const key = weekOf(weekStart);
      if (!cache.has(key)) cache.set(key, evaluate(key));
      return cache.get(key)!;
    },
    activity: (id) => byId.get(id),
  };
}
