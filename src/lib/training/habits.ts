import { addDays } from "../dates";
import { weekdayIndex } from "../metrics/load";
import { median } from "../metrics/stats";
import type { Sport } from "../metrics/sport";
import { isEbike } from "./estimate";
import { itemSplit, type Split } from "./intensity";

// What your history says about how and where you train: the weekdays of each kind of session, how
// long it usually lasts, where you do it and how hard. Plans read it as preferences: quality on the
// track days, the pool on its days, the mountain on yours.

export type HabitActivity = {
  startLocal: string;
  sport: Sport;
  typeKey: string;
  durationS: number | null;
  movingS: number | null;
  locationName: string | null;
  zoneS?: number[] | null;
  teLabel?: string | null;
};

export const HABIT_WEEKS = 16;
// Track sessions are rare, so they are read over a year.
export const TRACK_WEEKS = 52;
// A weekday counts as "yours" when it holds at least this share of the sessions of a kind.
const DAY_SHARE = 0.25;
const MIN_SESSIONS = 3;
// A place counts as "the" place when it holds at least this share of the sessions.
const PLACE_SHARE = 0.3;

export type Habit = {
  // The kind of session: the activity's type, e.g. track_running, lap_swimming, hiking.
  typeKey: string;
  sport: Sport;
  sessions: number;
  perWeek: number;
  // Sessions per weekday, Monday first.
  weekdays: number[];
  // The weekdays holding at least a quarter of the sessions, most used first.
  days: number[];
  typicalMin: number;
  // Places in order of use, each with its share of the sessions.
  places: { name: string; share: number }[];
  // Share of the time at each intensity, null when nothing says.
  intensity: Split | null;
};

// Habits per kind of session over the last 16 weeks, the most frequent first. E-bike rides are a
// kind of their own: they are not cycling for this purpose.
export function learnHabits(activities: HabitActivity[], today: string, weeks = HABIT_WEEKS): Habit[] {
  const from = addDays(today, -weeks * 7);
  const recent = activities.filter((a) => a.startLocal.slice(0, 10) > from && a.startLocal.slice(0, 10) <= today);
  const byType = Map.groupBy(recent, (a) => a.typeKey);
  const habits: Habit[] = [];
  for (const [typeKey, list] of byType) {
    const weekdays = new Array<number>(7).fill(0);
    for (const a of list) weekdays[weekdayIndex(a.startLocal)]++;
    const places = [
      ...Map.groupBy(
        list.filter((a) => a.locationName),
        (a) => a.locationName!,
      ),
    ]
      .map(([name, group]) => ({ name, share: group.length / list.length }))
      .filter((p) => p.share >= PLACE_SHARE)
      .sort((a, b) => b.share - a.share);
    const split = list.reduce<Split>(
      (sum, a) => {
        const s = itemSplit({
          sport: a.sport,
          kind: "",
          seconds: a.movingS ?? a.durationS,
          zoneS: a.zoneS,
          teLabel: a.teLabel,
        });
        return s ? { low: sum.low + s.low, moderate: sum.moderate + s.moderate, high: sum.high + s.high } : sum;
      },
      { low: 0, moderate: 0, high: 0 },
    );
    const total = split.low + split.moderate + split.high;
    habits.push({
      typeKey,
      sport: list[0].sport,
      sessions: list.length,
      perWeek: list.length / weeks,
      weekdays,
      days: weekdays
        .map((n, day) => ({ n, day }))
        .filter(({ n }) => n / list.length >= DAY_SHARE)
        .sort((a, b) => b.n - a.n || a.day - b.day)
        .map(({ day }) => day),
      typicalMin: Math.round(median(list.map((a) => (a.durationS ?? a.movingS ?? 0) / 60)) ?? 0),
      places: places.slice(0, 3),
      intensity:
        total > 0 ? { low: split.low / total, moderate: split.moderate / total, high: split.high / total } : null,
    });
  }
  return habits.sort((a, b) => b.sessions - a.sessions);
}

// The weekday of your long runs: the most common one among the five longest runs of the period (by
// time, trail runs included), or Sunday without runs.
export function longRunDay(activities: HabitActivity[], today: string, weeks = HABIT_WEEKS): number {
  const from = addDays(today, -weeks * 7);
  const runs = activities
    .filter(
      (a) =>
        a.sport === "running" &&
        a.startLocal.slice(0, 10) > from &&
        a.startLocal.slice(0, 10) <= today &&
        (a.durationS ?? 0) > 0,
    )
    .sort((a, b) => b.durationS! - a.durationS!)
    .slice(0, 5);
  if (!runs.length) return 6;
  const counts = new Array<number>(7).fill(0);
  for (const r of runs) counts[weekdayIndex(r.startLocal)]++;
  // The most common day; a tie goes to the weekend, then the later day.
  return counts.map((n, day) => ({ n, day })).sort((a, b) => b.n - a.n || b.day - a.day)[0].day;
}

// The preferences a plan carries: where the sessions of each kind go, learned from the habits.
export type PlanPreferences = {
  // Weekdays (0 = Monday) for hard sessions on the track, and where it is.
  qualityDays: number[];
  qualityPlace: string | null;
  // Weekdays to place a supporting sport on (pool days, the mountain day).
  supportDays: Partial<Record<Sport, number[]>>;
  // Where a supporting sport usually happens, e.g. the mountain base.
  supportPlace: Partial<Record<Sport, string>>;
};

export const emptyPreferences = (): PlanPreferences => ({
  qualityDays: [],
  qualityPlace: null,
  supportDays: {},
  supportPlace: {},
});

// Sports a plan can place on preferred days.
const SUPPORT_SPORTS: Sport[] = ["swimming", "hiking", "cycling"];

// `recent` are the habits of the last weeks, `year` those of the last year (for the rarer track sessions).
export function preferencesFrom(recent: Habit[], year: Habit[] = recent): PlanPreferences {
  const habits = recent;
  const prefs = emptyPreferences();
  // Hard running happens on the track: its days and place. Without track sessions, no preference.
  const track = year.find((h) => h.typeKey === "track_running" && h.sessions >= MIN_SESSIONS);
  if (track) {
    prefs.qualityDays = track.days;
    prefs.qualityPlace = track.places[0]?.name ?? null;
  }
  for (const sport of SUPPORT_SPORTS) {
    // The biggest habit of the sport, e-bike rides apart.
    const h = habits
      .filter((x) => x.sport === sport && !isEbike(x.typeKey) && x.sessions >= MIN_SESSIONS)
      .sort((a, b) => b.sessions - a.sessions)[0];
    if (!h) continue;
    if (h.days.length) prefs.supportDays[sport] = h.days;
    if (h.places[0]) prefs.supportPlace[sport] = h.places[0].name;
  }
  return prefs;
}
