import type { Intensity } from "./estimate";
import type { MatchPlanned } from "./match";

export type WorkoutState = "done" | "partial" | "longer" | "missed" | "skipped" | "today" | "upcoming";

const DONE_LOW = 0.8;
const DONE_HIGH = 1.25;

// `ratio` is how much was done against the plan: time for the same sport, load for a stand-in
// (execution.ts), null when it cannot be told.
export function workoutState(
  p: Pick<MatchPlanned, "date" | "status">,
  ratio: number | null | undefined,
  matched: boolean,
  today: string,
): WorkoutState {
  if (p.status === "skipped") return "skipped";
  if (matched) {
    if (ratio === null || ratio === undefined) return "done";
    return ratio < DONE_LOW ? "partial" : ratio > DONE_HIGH ? "longer" : "done";
  }
  return p.date < today ? "missed" : p.date === today ? "today" : "upcoming";
}

// Key sessions are the ones a week is built around.
export const isKeySession = (p: { kind: string; intensity: Intensity }) =>
  p.intensity === "high" || p.kind === "long" || p.kind === "race";
