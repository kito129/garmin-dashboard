import { addDays, daysBetween } from "../dates";
import { trainingLoadSeries } from "../metrics/load";
import type { Sport } from "../metrics/sport";
import { predictTime, vdotFromEffort } from "./vdot";

// A goal measured against a race you already ran: last year's edition of the same event, or the
// best result at a similar distance. "Sgamelaa 2027" is read against Sgamelaa 2026: how long it
// took, what the target asks of that time, and how your form then compares with now.

export type RefActivity = {
  id: number;
  name: string | null;
  sport: Sport;
  startLocal: string;
  distanceM: number | null;
  durationS: number | null;
  elevGainM: number | null;
  eventType: string | null;
  trainingLoad: number | null;
};

export type RefGoal = {
  id: number;
  name: string;
  sport: string;
  eventDate: string;
  distanceM: number | null;
  elevGainM: number | null;
  targetTimeS: number | null;
  notes: string | null;
  referenceActivityId: number | null;
  resultActivityId: number | null;
};

// How much metres of climbing weigh, in flat distance (Naismith-like: 100 m up is about 1 km).
const CLIMB_M_PER_FLAT_M = 10;
// An earlier edition falls in the same season of the year, within this many days.
const SAME_SEASON_DAYS = 21;
const DISTANCE_TOLERANCE = 0.15;
const ELEVATION_TOLERANCE = 0.25;

const GENERIC_WORDS = new Set([
  "run",
  "running",
  "trail",
  "race",
  "half",
  "marathon",
  "ultra",
  "the",
  "del",
  "della",
  "di",
  "pb",
]);

// The distinctive words of an event name: "Sgamelaa 2027" -> sgamelaa. Years and generic words go.
export function nameTokens(name: string | null | undefined): string[] {
  return (name ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[^a-z]+/)
    .filter((w) => w.length >= 3 && !GENERIC_WORDS.has(w));
}

export const sameSport = (goalSport: string, a: Sport) =>
  goalSport === a || (goalSport === "multisport" && a === "running");

// The goal's effort as a flat distance, so a mountain race compares with a flat one by VDOT.
export const effortMeters = (distanceM: number, elevGainM: number | null) =>
  distanceM + (elevGainM ?? 0) * CLIMB_M_PER_FLAT_M;

const within = (value: number | null, target: number | null, tolerance: number) =>
  value !== null && target !== null && target > 0 && Math.abs(value - target) <= target * tolerance;

// Same time of year, ignoring the year: days between the two dates, wrapped to ±182.
function seasonGap(a: string, b: string): number {
  const shifted = `${b.slice(0, 4)}-${a.slice(5)}`;
  const gap = Math.abs(daysBetween(shifted, b));
  return Math.min(gap, 365 - gap);
}

export type Suggestion = { activity: RefActivity; score: number; reasons: string[] };

// The earlier edition of a goal's event: it has the event's name, and the more it is also the same
// time of year, distance and climb the better. The best match, or null.
export function suggestReference(goal: RefGoal, activities: RefActivity[], today: string): Suggestion | null {
  const tokens = nameTokens(goal.name);
  let best: Suggestion | null = null;
  for (const a of activities) {
    const date = a.startLocal.slice(0, 10);
    if (
      a.id === goal.resultActivityId ||
      date >= goal.eventDate ||
      date >= today ||
      !sameSport(goal.sport, a.sport) ||
      !a.durationS
    )
      continue;
    const reasons: string[] = [];
    let score = 0;
    // An edition has the event's name; a goal still to be chosen has none to match.
    const shared = tokens.filter((t) => nameTokens(a.name).includes(t));
    if (!shared.length) continue;
    score += 3;
    reasons.push(`same name (${shared.join(", ")})`);
    const gap = seasonGap(goal.eventDate, date);
    if (gap <= SAME_SEASON_DAYS) {
      score += 1;
      reasons.push("same time of year");
    }
    if (within(a.distanceM, goal.distanceM, DISTANCE_TOLERANCE)) {
      score += 1;
      reasons.push("same distance");
    }
    if (within(a.elevGainM, goal.elevGainM, ELEVATION_TOLERANCE)) {
      score += 0.5;
      reasons.push("same climbing");
    }
    if (a.eventType === "race") score += 0.5;
    if (!best || score > best.score || (score === best.score && date > best.activity.startLocal))
      best = { activity: a, score, reasons };
  }
  return best;
}

// The result of the event itself, once it has been run: an activity on the day (or the day after)
// of the same sport and about the same distance.
export function suggestResult(goal: RefGoal, activities: RefActivity[], today: string): RefActivity | null {
  if (goal.eventDate > today || goal.resultActivityId) return null;
  const found = activities.filter((a) => {
    const date = a.startLocal.slice(0, 10);
    return (
      sameSport(goal.sport, a.sport) &&
      date >= goal.eventDate &&
      date <= addDays(goal.eventDate, 1) &&
      (goal.distanceM === null || within(a.distanceM, goal.distanceM, DISTANCE_TOLERANCE))
    );
  });
  return (
    found.sort(
      (a, b) =>
        Number(b.eventType === "race") - Number(a.eventType === "race") || (b.distanceM ?? 0) - (a.distanceM ?? 0),
    )[0] ?? null
  );
}

// The fastest result at about the goal's distance (by VDOT of the effort), for a goal with no
// earlier edition, e.g. a half marathon still to be chosen.
export function bestSimilar(goal: RefGoal, activities: RefActivity[], today: string): RefActivity | null {
  if (!goal.distanceM) return null;
  const effort = effortMeters(goal.distanceM, goal.elevGainM);
  let best: { a: RefActivity; vdot: number } | null = null;
  for (const a of activities) {
    if (
      !a.durationS ||
      !a.distanceM ||
      a.startLocal.slice(0, 10) >= today ||
      !sameSport(goal.sport, a.sport) ||
      a.eventType !== "race"
    )
      continue;
    if (!within(effortMeters(a.distanceM, a.elevGainM), effort, DISTANCE_TOLERANCE)) continue;
    const vdot = vdotFromEffort(effortMeters(a.distanceM, a.elevGainM), a.durationS);
    if (!best || vdot > best.vdot) best = { a, vdot };
  }
  return best?.a ?? null;
}

// "-30min 2026" in the notes: thirty minutes faster than the reference.
export function targetFromNotes(notes: string | null | undefined, referenceS: number): number | null {
  const m = /[-−–]\s*(\d+(?:[.,]\d+)?)\s*(?:min|m\b|')/i.exec(notes ?? "");
  if (!m) return null;
  const faster = Number(m[1].replace(",", ".")) * 60;
  return faster > 0 && faster < referenceS ? referenceS - faster : null;
}

export type ReferenceSource = "chosen" | "suggested" | "best-similar";

export type GoalComparison = {
  source: ReferenceSource | null;
  reasons: string[];
  reference: {
    activityId: number;
    name: string | null;
    date: string;
    timeS: number;
    distanceM: number | null;
    elevGainM: number | null;
    paceSPerKm: number | null;
  } | null;
  target: { timeS: number; from: "goal" | "notes" } | null;
  // Reference time minus target: how much faster the goal asks you to be (negative: slower is fine).
  gapS: number | null;
  // What your current form predicts for the goal, from VDOT.
  predictedS: number | null;
  // Form on the reference day and now.
  form: { then: { ctl: number | null; vdot: number | null }; now: { ctl: number | null; vdot: number | null } } | null;
  // A result suggested for a race that is over and not yet linked.
  resultSuggestion: RefActivity | null;
};

const ctlOn = (series: ReturnType<typeof trainingLoadSeries>, date: string) => {
  const day = series.find((d) => d.date === date);
  return day ? Math.round(day.ctl) : null;
};

export function compareGoal(
  goal: RefGoal,
  activities: RefActivity[],
  today: string,
  vdotNow: number | null,
): GoalComparison {
  const chosen = goal.referenceActivityId ? activities.find((a) => a.id === goal.referenceActivityId) : undefined;
  const suggested = chosen ? null : suggestReference(goal, activities, today);
  const similar = chosen || suggested ? null : bestSimilar(goal, activities, today);
  const ref = chosen ?? suggested?.activity ?? similar ?? null;
  const source: ReferenceSource | null = chosen ? "chosen" : suggested ? "suggested" : similar ? "best-similar" : null;
  const resultSuggestion = suggestResult(goal, activities, today);

  if (!ref || !ref.durationS) {
    const predictedS =
      vdotNow && goal.distanceM ? predictTime(vdotNow, effortMeters(goal.distanceM, goal.elevGainM)) : null;
    return {
      source: null,
      reasons: [],
      reference: null,
      target: goal.targetTimeS ? { timeS: goal.targetTimeS, from: "goal" } : null,
      gapS: null,
      predictedS,
      form: null,
      resultSuggestion,
    };
  }

  const date = ref.startLocal.slice(0, 10);
  const targetS = goal.targetTimeS ?? targetFromNotes(goal.notes, ref.durationS);
  const effort = goal.distanceM ? effortMeters(goal.distanceM, goal.elevGainM) : null;
  const series = trainingLoadSeries(
    activities.map((a) => ({ startLocal: a.startLocal, trainingLoad: a.trainingLoad })),
    today,
  );
  return {
    source,
    reasons: suggested?.reasons ?? (similar ? ["fastest race at a similar distance"] : []),
    reference: {
      activityId: ref.id,
      name: ref.name,
      date,
      timeS: ref.durationS,
      distanceM: ref.distanceM,
      elevGainM: ref.elevGainM,
      paceSPerKm: ref.distanceM ? ref.durationS / (ref.distanceM / 1000) : null,
    },
    target: targetS ? { timeS: targetS, from: goal.targetTimeS ? "goal" : "notes" } : null,
    gapS: targetS ? ref.durationS - targetS : null,
    predictedS: vdotNow && effort ? predictTime(vdotNow, effort) : null,
    form: {
      then: {
        ctl: ctlOn(series, date),
        vdot: ref.distanceM
          ? Math.round(vdotFromEffort(effortMeters(ref.distanceM, ref.elevGainM), ref.durationS) * 10) / 10
          : null,
      },
      now: { ctl: ctlOn(series, today), vdot: vdotNow },
    },
    resultSuggestion,
  };
}
