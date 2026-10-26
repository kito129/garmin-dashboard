import { addDays } from "../dates";
import { periodStart } from "../metrics/load";
import type { Sport } from "../metrics/sport";
import { type ActivityForSummary, isKeySession, type PlannedForSummary, weekSummary } from "./compliance";
import { type Calibration, INTENSITIES, type Intensity } from "./estimate";
import { matchWorkouts } from "./match";
import type { Phase, PlanSkeleton } from "./skeleton";

// The whole plan at a glance, week by week. The skeleton says what each week is for (phase,
// cutback, target); the planned workouts say what is actually in it. Matching to real activities
// is done per week with the same functions as the Week tab, so the numbers agree with it.

export type PlanSummaryInput = {
  startDate: string;
  endDate: string;
  skeleton: PlanSkeleton | null;
  raceDate: string | null;
  // Every workout of the plan, any status.
  workouts: PlannedForSummary[];
  activities: ActivityForSummary[];
  calibration: Calibration;
  // "YYYY-MM-DD"
  today: string;
};

export type PlanWeekRow = {
  weekStart: string;
  // 1-based position on the plan's week axis.
  index: number;
  // From the skeleton; null for a manual plan or a week it does not cover.
  phase: Phase | null;
  cutback: boolean;
  raceWeek: boolean;
  // The skeleton's target for the week, in seconds.
  targetS: number | null;
  // Planned workouts only; a workout without a duration counts as a session of no time.
  plannedS: number;
  // Matched activity time, capped at what was planned.
  doneS: number;
  sessions: number;
  plannedLoad: number;
  // Planned seconds by intensity; adds up to plannedS.
  intensityS: Record<Intensity, number>;
  keySessions: { done: number; total: number };
};

export type PlanTotals = {
  // Weeks with something planned.
  plannedWeeks: number;
  plannedS: number;
  sessions: number;
  plannedLoad: number;
  // Planned time per week with something planned.
  weeklyAvgS: number;
  peakWeek: { weekStart: string; index: number; seconds: number } | null;
  longPeak: { seconds: number; date: string; sport: Sport } | null;
  // Measured against the work that is due: dated before today, or already done. A session still
  // to come is not a missed one.
  toDate: { plannedS: number; doneS: number; compliance: number | null; keySessions: { done: number; total: number } };
};

export type PlanSummary = { weeks: PlanWeekRow[]; totals: PlanTotals };

const weekOf = (date: string) => periodStart(date, "week");

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    const group = groups.get(k);
    if (group) group.push(item);
    else groups.set(k, [item]);
  }
  return groups;
}

// Every Monday from the plan's first week to its last. A workout dated outside the plan extends
// the axis rather than being dropped, so the weeks always add up to the totals.
function weekAxis(startDate: string, endDate: string, workouts: PlannedForSummary[]): string[] {
  const dates = [startDate, endDate, ...workouts.map((w) => w.date)].sort();
  const weeks: string[] = [];
  for (let week = weekOf(dates[0]); week <= weekOf(dates.at(-1)!); week = addDays(week, 7)) weeks.push(week);
  return weeks;
}

export function summarizePlan(input: PlanSummaryInput): PlanSummary {
  const { skeleton, raceDate, calibration, today } = input;
  const axis = weekAxis(input.startDate, input.endDate, input.workouts);
  const workoutsByWeek = groupBy(input.workouts, (w) => weekOf(w.date));
  const activitiesByWeek = groupBy(input.activities, (a) => weekOf(a.date));
  const skeletonByWeek = new Map(skeleton?.weeks.map((w) => [w.weekStart, w]));

  const toDate = { plannedS: 0, doneS: 0, keyDone: 0, keyTotal: 0 };
  const weeks = axis.map((weekStart, i): PlanWeekRow => {
    const workouts = workoutsByWeek.get(weekStart) ?? [];
    const activities = activitiesByWeek.get(weekStart) ?? [];
    const { matches } = matchWorkouts(workouts, activities, today);
    const summary = weekSummary(workouts, activities, matches, calibration);

    const matched = new Set(matches.map((m) => m.plannedId));
    const planned = workouts.filter((w) => w.status === "planned");
    const intensityS = Object.fromEntries(INTENSITIES.map((k) => [k, 0])) as Record<Intensity, number>;
    for (const w of planned) intensityS[w.intensity] += w.durationS ?? 0;

    const due = weekSummary(
      planned.filter((w) => w.date < today || matched.has(w.id)),
      activities,
      matches,
      calibration,
    );
    toDate.plannedS += due.plannedSeconds;
    toDate.doneS += due.doneSeconds;
    toDate.keyDone += due.keySessions.done;
    toDate.keyTotal += due.keySessions.total;

    const sk = skeletonByWeek.get(weekStart);
    return {
      weekStart,
      index: i + 1,
      phase: sk?.phase ?? null,
      cutback: sk?.cutback ?? false,
      // The goal's own date wins over a skeleton that may predate a change of date.
      raceWeek: raceDate ? weekOf(raceDate) === weekStart : (sk?.raceWeek ?? false),
      targetS: sk ? sk.targets.totalMin * 60 : null,
      plannedS: summary.plannedSeconds,
      doneS: summary.doneSeconds,
      sessions: planned.length,
      plannedLoad: summary.plannedLoad,
      intensityS,
      keySessions: summary.keySessions,
    };
  });

  const plannedWeeks = weeks.filter((w) => w.plannedS > 0);
  const plannedS = weeks.reduce((sum, w) => sum + w.plannedS, 0);
  const peak = plannedWeeks.reduce<PlanWeekRow | null>((best, w) => (!best || w.plannedS > best.plannedS ? w : best), null);

  // The long session of the goal sport, or of any sport for a plan without one.
  const goalSport = skeleton?.goalSport ?? null;
  const longPeak = input.workouts
    .filter((w) => w.status === "planned" && w.kind === "long" && w.durationS && (!goalSport || w.sport === goalSport))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)
    .reduce<PlanTotals["longPeak"]>(
      (best, w) => (!best || w.durationS! > best.seconds ? { seconds: w.durationS!, date: w.date, sport: w.sport } : best),
      null,
    );

  return {
    weeks,
    totals: {
      plannedWeeks: plannedWeeks.length,
      plannedS,
      sessions: weeks.reduce((sum, w) => sum + w.sessions, 0),
      plannedLoad: weeks.reduce((sum, w) => sum + w.plannedLoad, 0),
      weeklyAvgS: plannedWeeks.length ? plannedS / plannedWeeks.length : 0,
      peakWeek: peak ? { weekStart: peak.weekStart, index: peak.index, seconds: peak.plannedS } : null,
      longPeak,
      toDate: {
        plannedS: toDate.plannedS,
        doneS: toDate.doneS,
        compliance: toDate.plannedS > 0 ? toDate.doneS / toDate.plannedS : null,
        keySessions: { done: toDate.keyDone, total: toDate.keyTotal },
      },
    },
  };
}

export type PhaseBand = { phase: Phase; first: number; last: number };

// Runs of consecutive weeks in one phase, as indices into the weeks. A week without a phase breaks
// a run, and a phase that comes back later starts a new band.
export function phaseBands(weeks: { phase: Phase | null }[]): PhaseBand[] {
  const bands: PhaseBand[] = [];
  weeks.forEach(({ phase }, i) => {
    if (!phase) return;
    const last = bands.at(-1);
    if (last && last.phase === phase && last.last === i - 1) last.last = i;
    else bands.push({ phase, first: i, last: i });
  });
  return bands;
}

// Index of the week holding a date (Monday to Sunday), or null outside the plan.
export function weekIndexAt(weeks: { weekStart: string }[], date: string): number | null {
  const i = weeks.findIndex((w) => date >= w.weekStart && date <= addDays(w.weekStart, 6));
  return i === -1 ? null : i;
}
