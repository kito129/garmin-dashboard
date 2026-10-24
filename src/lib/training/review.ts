import type { HealthDay } from "../queries/health";
import type { PlanWeek } from "../queries/planning";
import { isKeySession } from "./compliance";

// What the weekly review looks at, computed without AI: how the week went against the plan and
// signs that the athlete needs an easier week.

export type ReadinessFlag = { code: "missed-key" | "hrv-low" | "tsb-low" | "resting-hr-up"; message: string };

const LOW_HRV = new Set(["LOW", "UNBALANCED", "POOR"]);

export function readinessFlags(week: PlanWeek, health: HealthDay[], tsb: number | null): ReadinessFlag[] {
  const flags: ReadinessFlag[] = [];
  const missed = week.days.flatMap((d) => d.workouts).filter((w) => w.state === "missed" && isKeySession(w));
  if (missed.length) flags.push({ code: "missed-key", message: `Missed key session${missed.length > 1 ? "s" : ""}: ${missed.map((w) => w.title).join(", ")}.` });

  const lastWeek = health.slice(-7);
  const lowDays = lastWeek.filter((d) => d.hrvStatus && LOW_HRV.has(d.hrvStatus.toUpperCase())).length;
  if (lowDays >= 3) flags.push({ code: "hrv-low", message: `HRV was low or unbalanced on ${lowDays} of the last 7 days.` });

  if (tsb !== null && tsb < -30) flags.push({ code: "tsb-low", message: `Form (TSB) is ${Math.round(tsb)}: heavy fatigue.` });

  const rest = (days: HealthDay[]) => {
    const v = days.map((d) => d.restingHr).filter((x): x is number => x !== null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const recent = rest(health.slice(-3));
  const baseline = rest(health.slice(0, -3));
  if (recent !== null && baseline !== null && recent - baseline > 5) {
    flags.push({ code: "resting-hr-up", message: `Resting heart rate is ${Math.round(recent - baseline)} bpm above its usual ${Math.round(baseline)}.` });
  }
  return flags;
}

// The week in a compact form for the model.
export function weekForReview(week: PlanWeek) {
  return {
    weekStart: week.weekStart,
    sessions: week.days.flatMap((d) =>
      d.workouts.map((w) => ({
        date: w.date,
        title: w.title,
        kind: w.kind,
        plannedMin: w.durationS ? Math.round(w.durationS / 60) : undefined,
        plannedIntensity: w.intensity,
        state: w.state,
        actualMin: w.match?.activity.seconds ? Math.round(w.match.activity.seconds / 60) : undefined,
        actualIntensity: w.match?.activity.intensity ?? undefined,
      })),
    ),
    unplanned: week.days.flatMap((d) => d.unplanned.map((a) => ({ date: a.date, what: a.name ?? a.typeKey, min: a.seconds ? Math.round(a.seconds / 60) : undefined, load: a.trainingLoad ? Math.round(a.trainingLoad) : undefined }))),
    compliancePct: week.summary.compliance !== null ? Math.round(week.summary.compliance * 100) : null,
    keySessions: `${week.summary.keySessions.done}/${week.summary.keySessions.total}`,
    load: { planned: week.summary.plannedLoad, actual: week.summary.actualLoad },
  };
}
