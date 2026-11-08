import { periodStart } from "../metrics/load";
import type { Sport } from "../metrics/sport";
import { daysBetween } from "../dates";
import { isEbike } from "./estimate";
import { isQualityKind } from "./kinds";

// Pairs planned workouts with the activities that fulfilled them. Computed whenever a week is
// read, so it follows new syncs and edits without storing anything; a manual link always wins and
// an activity unlinked by hand (excludedActivityIds) is never paired with that workout again.
//
// The same sport is the natural match. When nothing of that sport was done, an activity that gives
// a similar stimulus stands in for it: a mountain hike for the long run, a ride for an easy run,
// yoga for mobility. Each stand-in carries a specificity below 1, which lowers the execution score.

export type MatchPlanned = {
  id: number;
  date: string;
  slot: number;
  sport: Sport;
  kind: string;
  durationS: number | null;
  activityId: number | null;
  status: "planned" | "skipped";
  excludedActivityIds?: number[] | null;
  // Expected training load, from your own history (estimate.ts). Lets a stand-in of another sport
  // be compared by effort rather than by time.
  estLoad?: number | null;
};
export type MatchActivity = {
  id: number;
  date: string;
  startUtc: number;
  sport: Sport;
  seconds: number | null;
  typeKey?: string;
  trainingLoad?: number | null;
  elevGainM?: number | null;
  distanceM?: number | null;
};
export type Match = { plannedId: number; activityId: number; shiftDays: number; manual: boolean; specificity: number };

export type MatchOptions = { trail?: boolean };

const MAX_COST = Math.log(3); // at most 3× longer or shorter than planned
const SHIFT_COST_PER_DAY = 0.15;
const MAX_SHIFT_DAYS = 3;
const NO_DURATION_COST = 0.5;
// A stand-in always costs more than the real thing, and more the less specific it is.
const SUBSTITUTE_COST = 0.3;
const SPECIFICITY_COST = 0.5;
// Doing more than planned is cheaper than doing less: a 7-hour hike for a 35-minute long run is a
// generous stand-in, not a mismatch.
const OVER_WEIGHT = 0.3;

const AEROBIC: Sport[] = ["running", "cycling", "hiking", "swimming", "racket", "other"];
// A hike climbing at least this much stands in for a long run however long it lasted.
const LONG_HIKE_CLIMB_M = 300;
// Metres of climbing per kilometre that make a hike count as hill work.
export const STEEP_M_PER_KM = 80;
// A manual link always counts, but linking padel to a run does not make it a run.
const MANUAL_FLOOR = 0.5;

const isEbikeActivity = (a: Pick<MatchActivity, "typeKey">) => Boolean(a.typeKey && isEbike(a.typeKey));

// Metres climbed per kilometre, or null without both numbers.
export function climbPerKm(a: Pick<MatchActivity, "elevGainM" | "distanceM">): number | null {
  return a.elevGainM != null && a.distanceM ? a.elevGainM / (a.distanceM / 1000) : null;
}
const steep = (a: Pick<MatchActivity, "elevGainM" | "distanceM">) => (climbPerKm(a) ?? 0) >= STEEP_M_PER_KM;

// How well an activity stands in for a planned workout: 1 is the real thing, null means it does
// not count at all. The same sport is always 1.
export function specificity(
  p: Pick<MatchPlanned, "sport" | "kind" | "durationS">,
  a: Pick<MatchActivity, "sport" | "typeKey" | "seconds" | "elevGainM" | "distanceM">,
  options: MatchOptions = {},
): number | null {
  const ebike = isEbikeActivity(a);
  if (p.kind === "cross") return AEROBIC.includes(a.sport) && !ebike ? 1 : null;
  if (p.sport === a.sport) return 1;
  // A motor does the work a run, hike or swim is meant to do; its load still counts elsewhere.
  if (ebike) return null;
  switch (p.sport) {
    case "running": {
      if (p.kind === "long") {
        if (a.sport === "hiking") {
          const longEnough = Boolean(a.seconds && p.durationS && a.seconds >= p.durationS);
          return (a.elevGainM ?? 0) >= LONG_HIKE_CLIMB_M || longEnough ? (options.trail ? 0.85 : 0.7) : null;
        }
        return a.sport === "cycling" ? 0.5 : null;
      }
      if (p.kind === "easy" || p.kind === "recovery")
        return ["cycling", "hiking", "swimming"].includes(a.sport) ? 0.6 : null;
      if (p.kind === "hills") return a.sport === "hiking" && steep(a) ? 0.5 : null;
      return null; // tempo, intervals and the like need running
    }
    case "hiking":
      return a.sport === "running" ? 0.8 : a.sport === "cycling" ? 0.6 : null;
    case "cycling":
      if (isQualityKind(p.kind) || p.kind === "race" || p.kind === "brick") return null;
      return ["running", "hiking", "swimming"].includes(a.sport) ? 0.6 : null;
    case "swimming":
      if (p.kind === "intervals") return null;
      return ["running", "cycling", "hiking"].includes(a.sport) ? 0.5 : null;
    case "strength":
      return a.typeKey === "pilates" ? 0.5 : null;
    case "other":
      return AEROBIC.includes(a.sport) ? 0.8 : null;
    default:
      return null; // padel and yoga have no stand-ins
  }
}

// The real thing rather than a stand-in.
export const isSameSport = (p: Pick<MatchPlanned, "sport" | "kind">, a: Pick<MatchActivity, "sport">) =>
  p.sport === a.sport || p.kind === "cross";

// How far an activity is from what was planned, before any shift in days. The same sport compares
// time; a stand-in compares training load (time means little between a hike and a run), and doing
// more costs less than doing less.
function offBy(p: MatchPlanned, a: MatchActivity): number {
  if (isSameSport(p, a)) {
    if (!p.durationS || !a.seconds) return NO_DURATION_COST;
    return Math.abs(Math.log(a.seconds / p.durationS));
  }
  const pair =
    p.estLoad && a.trainingLoad
      ? [a.trainingLoad, p.estLoad]
      : p.durationS && a.seconds
        ? [a.seconds, p.durationS]
        : null;
  if (!pair) return NO_DURATION_COST;
  const [actual, planned] = pair;
  return actual >= planned ? OVER_WEIGHT * Math.log(actual / planned) : Math.log(planned / actual);
}

// Days from the planned date to the activity's: negative when it was done early.
const shiftOf = (p: Pick<MatchPlanned, "date">, a: Pick<MatchActivity, "date">) => daysBetween(p.date, a.date);

export function matchWorkouts(
  planned: MatchPlanned[],
  activities: MatchActivity[],
  today: string,
  options: MatchOptions = {},
): { matches: Match[]; unplanned: number[] } {
  const matches: Match[] = [];
  const usedPlanned = new Set<number>();
  const usedActivities = new Set<number>();
  const byId = new Map(activities.map((a) => [a.id, a]));
  const open = planned.filter((p) => p.status === "planned");

  const link = (p: MatchPlanned, a: MatchActivity, spec: number, manual: boolean) => {
    matches.push({ plannedId: p.id, activityId: a.id, shiftDays: shiftOf(p, a), manual, specificity: spec });
    usedPlanned.add(p.id);
    usedActivities.add(a.id);
  };

  for (const p of open) {
    const a = p.activityId ? byId.get(p.activityId) : undefined;
    if (a && !usedActivities.has(a.id)) link(p, a, specificity(p, a, options) ?? MANUAL_FLOOR, true);
  }

  type Pair = { p: MatchPlanned; a: MatchActivity; c: number; spec: number };
  // Within a pass, cheapest pairs first; ties keep the day's order (first slot to earliest activity).
  const assign = (pairs: Pair[]) => {
    pairs.sort((x, y) => x.c - y.c || x.p.slot - y.p.slot || x.a.startUtc - y.a.startUtc);
    for (const { p, a, spec } of pairs) {
      if (!usedPlanned.has(p.id) && !usedActivities.has(a.id)) link(p, a, spec, false);
    }
  };

  const candidates = (p: MatchPlanned, accept: (a: MatchActivity) => boolean): Pair[] =>
    activities.flatMap((a) => {
      if (!accept(a) || p.excludedActivityIds?.includes(a.id)) return [];
      const spec = specificity(p, a, options);
      if (spec === null) return [];
      const off = offBy(p, a);
      if (off > MAX_COST) return [];
      const substitute = isSameSport(p, a) ? 0 : SUBSTITUTE_COST + SPECIFICITY_COST * (1 - spec);
      return [{ p, a, spec, c: off + substitute + SHIFT_COST_PER_DAY * Math.abs(shiftOf(p, a)) }];
    });

  // An activity a few days off still counts for a past session, within the same week.
  const nearby = (p: MatchPlanned, a: MatchActivity) => {
    if (a.date === p.date) return true;
    if (p.date >= today) return false;
    return Math.abs(shiftOf(p, a)) <= MAX_SHIFT_DAYS && periodStart(a.date, "week") === periodStart(p.date, "week");
  };
  const stillOpen = () => open.filter((p) => !usedPlanned.has(p.id));

  // The real thing always comes first: the same sport on the day, then the same sport a few days
  // off, and only then a stand-in of another sport.
  assign(open.flatMap((p) => candidates(p, (a) => a.date === p.date && isSameSport(p, a))));
  assign(stillOpen().flatMap((p) => candidates(p, (a) => isSameSport(p, a) && nearby(p, a))));
  assign(stillOpen().flatMap((p) => candidates(p, (a) => !isSameSport(p, a) && nearby(p, a))));

  return { matches, unplanned: activities.filter((a) => !usedActivities.has(a.id)).map((a) => a.id) };
}
