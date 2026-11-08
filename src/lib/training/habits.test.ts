import { describe, expect, it } from "vitest";
import { type HabitActivity, learnHabits, longRunDay, preferencesFrom } from "./habits";

const act = (
  date: string,
  typeKey: string,
  sport: HabitActivity["sport"],
  minutes: number,
  locationName: string | null = null,
  over: Partial<HabitActivity> = {},
): HabitActivity => ({
  startLocal: `${date} 18:00:00`,
  sport,
  typeKey,
  durationS: minutes * 60,
  movingS: minutes * 60,
  locationName,
  ...over,
});

// A slice of the real history (Aug 2026 - Nov 2026): the track on Tuesdays and Thursdays, the pool
// on Mondays and Thursdays, the mountain on Saturdays, padel on Tuesdays and Saturdays.
const history: HabitActivity[] = [
  act("2026-09-08", "track_running", "running", 45, "Domodossola"), // Tue
  act("2026-09-24", "track_running", "running", 41, "Domodossola"), // Thu
  act("2026-10-13", "track_running", "running", 50, "Domodossola"), // Tue
  act("2026-10-01", "track_running", "running", 43, "Domodossola"), // Thu
  act("2026-10-19", "lap_swimming", "swimming", 51), // Mon
  act("2026-10-29", "lap_swimming", "swimming", 44), // Thu
  act("2026-11-05", "lap_swimming", "swimming", 43), // Thu
  act("2026-09-12", "hiking", "hiking", 240, "Malesco"), // Sat
  act("2026-09-19", "hiking", "hiking", 200, "Toceno"), // Sat
  act("2026-10-03", "hiking", "hiking", 260, "Craveggia"), // Sat
  act("2026-10-31", "hiking", "hiking", 443, "Antrona"), // Sat
  act("2026-10-07", "hiking", "hiking", 90, "Grosio"), // Wed
  act("2026-10-24", "e_bike_fitness", "cycling", 60, "Domodossola"), // Sat
  act("2026-10-30", "e_bike_fitness", "cycling", 60, "Domodossola"), // Fri
  act("2026-11-06", "e_bike_fitness", "cycling", 60, "Domodossola"), // Fri
  act("2026-02-10", "running", "running", 40, "Sesto San Giovanni"), // too old: outside 16 weeks
];
const TODAY = "2026-11-08";

describe("learnHabits", () => {
  const habits = learnHabits(history, TODAY);
  const of = (typeKey: string) => habits.find((h) => h.typeKey === typeKey)!;

  it("finds the weekdays, duration and place of each kind of session", () => {
    expect(of("track_running")).toMatchObject({ sessions: 4, days: [1, 3], typicalMin: 44 });
    expect(of("track_running").places[0]).toEqual({ name: "Domodossola", share: 1 });
    expect(of("lap_swimming").days).toEqual([3, 0]); // Thursday twice, Monday once
    expect(of("lap_swimming").places).toEqual([]);
    expect(of("hiking").days).toEqual([5]);
  });

  it("ignores what is older than 16 weeks and does not mix e-bikes into cycling", () => {
    expect(habits.find((h) => h.typeKey === "running")).toBeUndefined();
    expect(of("e_bike_fitness").sport).toBe("cycling");
  });

  it("does not name a place no more than a quarter of the hikes share", () => {
    expect(of("hiking").places).toEqual([]);
  });
});

describe("preferencesFrom", () => {
  it("puts quality on the track days, the pool on its days and the mountain on Saturday", () => {
    const prefs = preferencesFrom(learnHabits(history, TODAY));
    expect(prefs.qualityDays).toEqual([1, 3]);
    expect(prefs.qualityPlace).toBe("Domodossola");
    expect(prefs.supportDays.swimming).toEqual([3, 0]);
    expect(prefs.supportDays.hiking).toEqual([5]);
    expect(prefs.supportDays.cycling).toBeUndefined(); // only e-bike rides
  });

  it("reads the track over a year, since it is a rare habit", () => {
    const old = [
      act("2025-12-23", "track_running", "running", 43, "Domodossola"),
      act("2026-01-22", "track_running", "running", 41, "Domodossola"),
      act("2026-04-30", "track_running", "running", 50, "Domodossola"),
    ];
    const recentOnly = preferencesFrom(learnHabits(old, TODAY));
    expect(recentOnly.qualityDays).toEqual([]);
    const withYear = preferencesFrom(learnHabits(old, TODAY), learnHabits(old, TODAY, 52));
    expect(withYear.qualityDays.length).toBeGreaterThan(0);
    expect(withYear.qualityPlace).toBe("Domodossola");
  });

  it("has no preference without enough sessions", () => {
    const prefs = preferencesFrom(learnHabits(history.slice(0, 2), TODAY));
    expect(prefs.qualityDays).toEqual([]);
    expect(prefs.qualityPlace).toBeNull();
  });
});

describe("longRunDay", () => {
  it("is the weekday most of the longest runs happen on, not the day of the latest short one", () => {
    const runs = [
      act("2026-07-26", "trail_running", "running", 253), // Sun: VBS
      act("2026-08-16", "running", "running", 102), // Sun
      act("2026-08-30", "running", "running", 142), // Sun: Sgamelaa
      act("2026-09-06", "running", "running", 83), // Sun
      act("2026-08-01", "running", "running", 76), // Sat
      act("2026-10-22", "running", "running", 42), // Thu: restarting after the injury
    ];
    expect(longRunDay(runs, TODAY)).toBe(6);
    expect(longRunDay([], TODAY)).toBe(6);
  });
});
