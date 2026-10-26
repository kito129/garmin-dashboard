import type { Sport } from "../metrics/sport";
import { type Calibration, estimateLoad, type Intensity } from "./estimate";
import type { Match, MatchActivity, MatchPlanned } from "./match";

export type WorkoutState = "done" | "partial" | "longer" | "missed" | "skipped" | "today" | "upcoming";

const DONE_LOW = 0.8;
const DONE_HIGH = 1.25;

export function workoutState(p: Pick<MatchPlanned, "date" | "status" | "durationS">, actualSeconds: number | null | undefined, matched: boolean, today: string): WorkoutState {
  if (p.status === "skipped") return "skipped";
  if (matched) {
    if (!p.durationS || !actualSeconds) return "done";
    const ratio = actualSeconds / p.durationS;
    return ratio < DONE_LOW ? "partial" : ratio > DONE_HIGH ? "longer" : "done";
  }
  return p.date < today ? "missed" : p.date === today ? "today" : "upcoming";
}

// Key sessions are the ones a week is built around.
export const isKeySession = (p: { kind: string; intensity: Intensity }) => p.intensity === "high" || p.kind === "long" || p.kind === "race";

export type WeekSummary = {
  plannedSeconds: number;
  doneSeconds: number; // matched time, capped at what was planned
  compliance: number | null; // doneSeconds / plannedSeconds
  bySport: Partial<Record<Sport, { plannedSeconds: number; actualSeconds: number }>>;
  keySessions: { done: number; total: number };
  plannedLoad: number;
  actualLoad: number;
};

export type PlannedForSummary = MatchPlanned & { intensity: Intensity };
export type ActivityForSummary = MatchActivity & { trainingLoad: number | null };

export function weekSummary(
  planned: PlannedForSummary[],
  activities: ActivityForSummary[],
  matches: Match[],
  calibration: Calibration,
): WeekSummary {
  const byActivity = new Map(activities.map((a) => [a.id, a]));
  const matchOf = new Map(matches.map((m) => [m.plannedId, m]));
  const counted = planned.filter((p) => p.status === "planned");
  const bySport: WeekSummary["bySport"] = {};
  let plannedSeconds = 0;
  let doneSeconds = 0;
  let plannedLoad = 0;
  let keyDone = 0;

  for (const p of counted) {
    const s = p.durationS ?? 0;
    plannedSeconds += s;
    plannedLoad += s ? estimateLoad(p.sport, p.intensity, s, calibration) : 0;
    (bySport[p.sport] ??= { plannedSeconds: 0, actualSeconds: 0 }).plannedSeconds += s;
    const m = matchOf.get(p.id);
    const actual = m ? (byActivity.get(m.activityId)?.seconds ?? s) : 0;
    doneSeconds += Math.min(actual, s || actual);
    if (m && isKeySession(p)) keyDone++;
  }
  for (const a of activities) (bySport[a.sport] ??= { plannedSeconds: 0, actualSeconds: 0 }).actualSeconds += a.seconds ?? 0;

  return {
    plannedSeconds,
    doneSeconds,
    compliance: plannedSeconds > 0 ? doneSeconds / plannedSeconds : null,
    bySport,
    keySessions: { done: keyDone, total: counted.filter(isKeySession).length },
    plannedLoad: Math.round(plannedLoad),
    actualLoad: Math.round(activities.reduce((sum, a) => sum + (a.trainingLoad ?? 0), 0)),
  };
}
