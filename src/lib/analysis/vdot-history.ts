import type { TrainingActivity } from "../contract/training";
import { addDays } from "../dates";
import { isEbike } from "../training/estimate";
import { AEROBIC_CROSS, effortCandidates } from "../training/fitness";
import { pickVdot } from "../training/vdot";
import { weekStarts } from "./standards";

// VDOT from the efforts up to `date`, built like `fitnessSnapshot` does. The manual `training.vdot` setting is ignored.
export function vdotAt(activities: TrainingActivity[], date: string): number | null {
  const past = activities.filter((a) => a.startLocal.slice(0, 10) <= date);
  const runDates = past.filter((a) => a.sport === "running").map((a) => a.startLocal.slice(0, 10));
  const crossDates = past
    .filter((a) => AEROBIC_CROSS.includes(a.sport) && !isEbike(a.typeKey))
    .map((a) => a.startLocal.slice(0, 10));
  return pickVdot(effortCandidates(past), { today: date, runDates, crossDates })?.value ?? null;
}

const min = (a: string, b: string) => (a < b ? a : b);

// VDOT at the end of each week (Sunday, capped at `to`).
export function vdotHistory(
  activities: TrainingActivity[],
  from: string,
  to: string,
): { weeks: string[]; vdot: (number | null)[] } {
  const weeks = weekStarts(from, to);
  return { weeks, vdot: weeks.map((monday) => vdotAt(activities, min(addDays(monday, 6), to))) };
}
