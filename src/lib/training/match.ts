import { periodStart } from "../metrics/load";
import type { Sport } from "../metrics/sport";

// Pairs planned workouts with the activities that fulfilled them. Computed whenever a week is
// read, so it follows new syncs and edits without storing anything; a manual link always wins.

export type MatchPlanned = { id: number; date: string; slot: number; sport: Sport; kind: string; durationS: number | null; activityId: number | null; status: "planned" | "skipped" };
export type MatchActivity = { id: number; date: string; startUtc: number; sport: Sport; seconds: number | null };
export type Match = { plannedId: number; activityId: number; shiftDays: number; manual: boolean };

const MAX_COST = Math.log(3); // at most 3× longer or shorter than planned
const SHIFT_COST_PER_DAY = 0.2;
const MAX_SHIFT_DAYS = 2;
const NO_DURATION_COST = 0.5;
// Cross-training can be any aerobic sport; otherwise the sport must be the same (a hike does not
// fulfil a planned run: link it by hand if it should).
const CROSS_SPORTS: Sport[] = ["cycling", "hiking", "swimming", "running"];

export function compatible(p: Pick<MatchPlanned, "sport" | "kind">, a: Pick<MatchActivity, "sport">): boolean {
  if (p.kind === "cross") return CROSS_SPORTS.includes(a.sport);
  return p.sport === a.sport;
}

function cost(p: MatchPlanned, a: MatchActivity): number {
  if (!p.durationS || !a.seconds) return NO_DURATION_COST;
  return Math.abs(Math.log(a.seconds / p.durationS));
}

const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86_400_000);

export function matchWorkouts(planned: MatchPlanned[], activities: MatchActivity[], today: string): { matches: Match[]; unplanned: number[] } {
  const matches: Match[] = [];
  const usedPlanned = new Set<number>();
  const usedActivities = new Set<number>();
  const byId = new Map(activities.map((a) => [a.id, a]));
  const open = planned.filter((p) => p.status === "planned");

  for (const p of open) {
    if (p.activityId && byId.has(p.activityId) && !usedActivities.has(p.activityId)) {
      matches.push({ plannedId: p.id, activityId: p.activityId, shiftDays: dayDiff(byId.get(p.activityId)!.date, p.date), manual: true });
      usedPlanned.add(p.id);
      usedActivities.add(p.activityId);
    }
  }

  // Cheapest pairs first; ties keep the day's order (first planned slot to earliest activity).
  const assign = (pairs: { p: MatchPlanned; a: MatchActivity; c: number }[]) => {
    pairs.sort((x, y) => x.c - y.c || x.p.slot - y.p.slot || x.a.startUtc - y.a.startUtc);
    for (const { p, a, c } of pairs) {
      if (c > MAX_COST + SHIFT_COST_PER_DAY * MAX_SHIFT_DAYS || usedPlanned.has(p.id) || usedActivities.has(a.id)) continue;
      matches.push({ plannedId: p.id, activityId: a.id, shiftDays: dayDiff(a.date, p.date), manual: false });
      usedPlanned.add(p.id);
      usedActivities.add(a.id);
    }
  };

  const sameDay = open.flatMap((p) =>
    activities.filter((a) => a.date === p.date && compatible(p, a)).map((a) => ({ p, a, c: cost(p, a) })).filter((x) => x.c <= MAX_COST),
  );
  assign(sameDay);

  // A past session done a day or two early or late, within the same week, still counts.
  const shifted = open
    .filter((p) => !usedPlanned.has(p.id) && p.date < today)
    .flatMap((p) =>
      activities
        .filter((a) => {
          const days = Math.abs(dayDiff(a.date, p.date));
          return days > 0 && days <= MAX_SHIFT_DAYS && periodStart(a.date, "week") === periodStart(p.date, "week") && compatible(p, a);
        })
        .map((a) => ({ p, a, base: cost(p, a), c: cost(p, a) + SHIFT_COST_PER_DAY * Math.abs(dayDiff(a.date, p.date)) }))
        .filter((x) => x.base <= MAX_COST),
    );
  assign(shifted);

  return { matches, unplanned: activities.filter((a) => !usedActivities.has(a.id)).map((a) => a.id) };
}
