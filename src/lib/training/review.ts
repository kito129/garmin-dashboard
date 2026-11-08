import type { HealthDay } from "../queries/health";
import type { PlanWeek } from "../queries/planning";
import { activityLabel } from "../metrics/sport";
import { isKeySession } from "./compliance";
import { INTENSITIES } from "./estimate";

// What the weekly review looks at, computed without AI: how the week went against the plan and
// signs that the athlete needs an easier week.

export type ReadinessFlag = { code: "missed-key" | "hrv-low" | "tsb-low" | "resting-hr-up"; message: string };

const LOW_HRV = new Set(["LOW", "UNBALANCED", "POOR"]);

export function readinessFlags(week: PlanWeek, health: HealthDay[], tsb: number | null): ReadinessFlag[] {
  const flags: ReadinessFlag[] = [];
  const missed = week.days.flatMap((d) => d.workouts).filter((w) => w.state === "missed" && isKeySession(w));
  if (missed.length)
    flags.push({
      code: "missed-key",
      message: `Missed key session${missed.length > 1 ? "s" : ""}: ${missed.map((w) => w.title).join(", ")}.`,
    });

  const lastWeek = health.slice(-7);
  const lowDays = lastWeek.filter((d) => d.hrvStatus && LOW_HRV.has(d.hrvStatus.toUpperCase())).length;
  if (lowDays >= 3)
    flags.push({ code: "hrv-low", message: `HRV was low or unbalanced on ${lowDays} of the last 7 days.` });

  if (tsb !== null && tsb < -30)
    flags.push({ code: "tsb-low", message: `Form (TSB) is ${Math.round(tsb)}: heavy fatigue.` });

  const rest = (days: HealthDay[]) => {
    const v = days.map((d) => d.restingHr).filter((x): x is number => x !== null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const recent = rest(health.slice(-3));
  const baseline = rest(health.slice(0, -3));
  if (recent !== null && baseline !== null && recent - baseline > 5) {
    flags.push({
      code: "resting-hr-up",
      message: `Resting heart rate is ${Math.round(recent - baseline)} bpm above its usual ${Math.round(baseline)}.`,
    });
  }
  return flags;
}

const pctOf = (x: number | null) => (x === null ? null : Math.round(x * 100));
const minOf = (s: number | null | undefined) => (s ? Math.round(s / 60) : undefined);

// The week in a compact form for the model, with units in every name. The weekly review and the
// chat's getPlanWeek tool both use it, so they never disagree.
export function weekForReview(week: PlanWeek) {
  const s = week.due;
  return {
    weekStart: week.weekStart,
    sessions: week.days.flatMap((d) =>
      d.workouts.map((w) => ({
        id: w.id,
        date: w.date,
        title: w.title,
        sport: w.sport,
        kind: w.kind,
        plannedMin: minOf(w.durationS),
        plannedIntensity: w.intensity,
        fixed: w.fixed || undefined,
        state: w.state,
        doneAs: w.match ? `${activityLabel(w.match.activity)} on ${w.match.activity.date}` : undefined,
        standIn: w.execution?.standIn ?? undefined,
        actualMin: minOf(w.match?.activity.seconds),
        actualIntensity: w.match?.activity.intensity ?? undefined,
        executionPct: w.execution?.score,
        executionNotes: w.execution?.notes.length ? w.execution.notes.slice(0, 2) : undefined,
      })),
    ),
    unplanned: week.days.flatMap((d) =>
      d.unplanned.map((a) => ({
        date: a.date,
        sport: a.sport,
        what: activityLabel(a),
        min: minOf(a.seconds),
        // An activity that counts for another week is in that week's load, not this one's.
        load: a.trainingLoad && !a.countsToward ? Math.round(a.trainingLoad) : undefined,
        countsTowardWeekOf: a.countsToward,
      })),
    ),
    adherencePct: pctOf(s.adherence),
    executionPct: s.execution,
    volumePct: pctOf(s.volume),
    loadCompletionPct: pctOf(s.loadCompletion),
    keySessions: `${s.keySessions.done}/${s.keySessions.total}`,
    trainingLoad: { planned: s.plannedLoad, actual: s.actualLoad, extraFromUnplanned: s.extraLoad },
    actualIntensityMin: Object.fromEntries(INTENSITIES.map((k) => [k, Math.round(s.intensityActual[k] / 60)])),
  };
}
