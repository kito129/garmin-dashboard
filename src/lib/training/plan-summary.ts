import { addDays } from "../dates";
import { periodStart } from "../metrics/load";
import type { Sport } from "../metrics/sport";
import { emptyTally, mergeTallies, type PlanEvaluator, type TallyWithRates, weekOf, withRates } from "./evaluate";
import type { Intensity } from "./estimate";
import { type PlanParams, resolveParams } from "./plan-params";
import type { Split } from "./intensity";
import type { Phase, PlanSkeleton } from "./skeleton";

// The whole plan at a glance, week by week. The skeleton says what each week is for (phase,
// cutback, target); the planned workouts say what is actually in it. How each week went comes from
// the plan evaluator (evaluate.ts), the same one the Week tab reads, so the numbers agree with it.

type SummaryWorkout = {
  id: number;
  date: string;
  sport: Sport;
  kind: string;
  durationS: number | null;
  status: "planned" | "skipped";
  intensity: Intensity;
};

export type PlanSummaryInput = {
  startDate: string;
  endDate: string;
  skeleton: PlanSkeleton | null;
  raceDate: string | null;
  // Every workout of the plan, any status.
  workouts: SummaryWorkout[];
  evaluator: PlanEvaluator;
  // Numbers changed by hand or by the reviewer, over each week's model.
  params?: Partial<PlanParams>;
};

export type PlanWeekRow = {
  weekStart: string;
  // 1-based position on the plan's week axis.
  index: number;
  // From the skeleton; null for a manual plan or a week it does not cover.
  phase: Phase | null;
  cutback: boolean;
  raceWeek: boolean;
  // In a season: the race the week works toward, and whether it is a recovery week after one.
  goalName: string | null;
  recovery: boolean;
  // The skeleton's target for the week, in seconds.
  targetS: number | null;
  // Planned workouts only; a workout without a duration counts as a session of no time.
  plannedS: number;
  // Matched activity time, capped at what was planned.
  doneS: number;
  sessions: number;
  plannedLoad: number;
  // Endurance time by intensity (strength and yoga left out): planned, and done in all activities.
  intensityS: Split;
  actualIntensityS: Split;
  // Rates of the workouts due so far; null for a week still to come.
  adherence: number | null;
  execution: number | null;
  // Training load of everything done in the week, and of what matched no workout.
  actualLoad: number;
  extraLoad: number;
  lowShare: TallyWithRates["lowShare"];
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
  toDate: TallyWithRates;
};

export type PlanSummary = { weeks: PlanWeekRow[]; totals: PlanTotals };

// Every Monday from the plan's first week to its last. A workout dated outside the plan extends
// the axis rather than being dropped, so the weeks always add up to the totals.
function weekAxis(startDate: string, endDate: string, workouts: SummaryWorkout[]): string[] {
  const dates = [startDate, endDate, ...workouts.map((w) => w.date)].sort();
  const weeks: string[] = [];
  for (let week = weekOf(dates[0]); week <= weekOf(dates.at(-1)!); week = addDays(week, 7)) weeks.push(week);
  return weeks;
}

export function summarizePlan(input: PlanSummaryInput): PlanSummary {
  const { skeleton, raceDate, evaluator } = input;
  const axis = weekAxis(input.startDate, input.endDate, input.workouts);
  const skeletonByWeek = new Map(skeleton?.weeks.map((w) => [w.weekStart, w]));

  let toDate = emptyTally();
  const weeks = axis.map((weekStart, i): PlanWeekRow => {
    const ev = evaluator.week(weekStart);
    toDate = mergeTallies(toDate, ev.due);
    // The easy share each week aims for is its training model's.
    const target = resolveParams(skeletonByWeek.get(weekStart)?.model ?? "classic", input.params).lowShare;
    const week = withRates(ev.week, target);
    const due = withRates(ev.due, target);
    const sk = skeletonByWeek.get(weekStart);
    return {
      weekStart,
      index: i + 1,
      phase: sk?.phase ?? null,
      cutback: sk?.cutback ?? false,
      // The goal's own date wins over a skeleton that may predate a change of date; in a season each
      // week knows its own race.
      raceWeek: sk?.goal ? sk.raceWeek : raceDate ? weekOf(raceDate) === weekStart : (sk?.raceWeek ?? false),
      goalName: sk?.goal?.name ?? null,
      recovery: sk?.recovery ?? false,
      targetS: sk ? sk.targets.totalMin * 60 : null,
      plannedS: week.plannedS,
      doneS: week.doneS,
      sessions: week.sessions,
      plannedLoad: week.plannedLoad,
      intensityS: week.intensityPlanned,
      actualIntensityS: week.intensityActual,
      adherence: due.adherence,
      execution: due.execution,
      actualLoad: week.actualLoad,
      extraLoad: week.extraLoad,
      lowShare: week.lowShare,
    };
  });

  const plannedWeeks = weeks.filter((w) => w.plannedS > 0);
  const plannedS = weeks.reduce((sum, w) => sum + w.plannedS, 0);
  const peak = plannedWeeks.reduce<PlanWeekRow | null>(
    (best, w) => (!best || w.plannedS > best.plannedS ? w : best),
    null,
  );

  // The long session of the goal sport, or of any sport for a plan without one.
  const goalSport = skeleton?.goalSport ?? null;
  const longPeak = input.workouts
    .filter((w) => w.status === "planned" && w.kind === "long" && w.durationS && (!goalSport || w.sport === goalSport))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)
    .reduce<PlanTotals["longPeak"]>(
      (best, w) =>
        !best || w.durationS! > best.seconds ? { seconds: w.durationS!, date: w.date, sport: w.sport } : best,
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
      toDate: withRates(toDate),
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
