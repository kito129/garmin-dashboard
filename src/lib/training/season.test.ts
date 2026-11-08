import { describe, expect, it } from "vitest";
import type { FitnessSnapshot } from "./fitness";
import type { PlanInputs } from "../contract/plans";
import { buildSeason, type SeasonGoal } from "./season";

const week = (hours: number) => ({ hoursPerWeek: hours, kmPerWeek: 0, sessionsPerWeek: 2, loadPerWeek: 0 });
const fitness = {
  asOf: "2026-11-08",
  vdot: null,
  predictions: [],
  paces: null,
  zones: null,
  volume: [{ sport: "running", weeks4: week(1.3), weeks8: week(1.5) }],
  longestRun8w: { activityId: 1, date: "2026-10-22", km: 7.5, minutes: 42 },
  load: null,
  hrv: null,
  restingHr: null,
  daysSinceLastRun: 2,
  longestRunGap90d: 5,
} as unknown as FitnessSnapshot;
const inputs: PlanInputs = {
  availability: [60, 150, 60, 90, 60, 150, 180],
  longDay: 6,
  support: [{ sport: "swimming", sessionsPerWeek: 1 }],
  strength: 2,
  mobility: 1,
  fixed: [],
  constraints: "",
};

// The goals of the real athlete: a half marathon in March, then the two mountain races of summer 2027.
const HALF: SeasonGoal = {
  id: 1,
  name: "PB Half Marathon",
  sport: "running",
  eventDate: "2027-03-01",
  distanceM: 21_142,
  elevGainM: 200,
  targetTimeS: 5580,
  priority: "A",
};
const VBS: SeasonGoal = {
  id: 3,
  name: "VBS 2027",
  sport: "running",
  eventDate: "2027-07-25",
  distanceM: 20_230,
  elevGainM: 1855,
  targetTimeS: 13_200,
  priority: "A",
};
const SGAMELAA: SeasonGoal = {
  id: 2,
  name: "Sgamelaa 2027",
  sport: "running",
  eventDate: "2027-08-29",
  distanceM: 26_000,
  elevGainM: 530,
  targetTimeS: 7800,
  priority: "A",
};
const season = () => buildSeason({ goals: [SGAMELAA, HALF, VBS], startDate: "2026-11-09", inputs, fitness });

describe("buildSeason", () => {
  it("is one continuous run of weeks, each working toward the next race", () => {
    const { weeks } = season();
    expect(weeks[0].weekStart).toBe("2026-11-09");
    weeks.forEach((w, i) => {
      expect(w.index).toBe(i + 1);
      if (i)
        expect(w.weekStart).toBe(
          new Date(Date.parse(`${weeks[i - 1].weekStart}T12:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10),
        );
    });
    const names = weeks.map((w) => w.goal!.name);
    expect(names[0]).toBe("PB Half Marathon");
    expect(names.at(-1)).toBe("Sgamelaa 2027");
    expect([...new Set(names)]).toEqual(["PB Half Marathon", "VBS 2027", "Sgamelaa 2027"]);
    // Never going back to an earlier race.
    expect(names.join()).toBe(
      [...names]
        .sort(
          (a, b) =>
            ["PB Half Marathon", "VBS 2027", "Sgamelaa 2027"].indexOf(a) -
            ["PB Half Marathon", "VBS 2027", "Sgamelaa 2027"].indexOf(b),
        )
        .join(),
    );
  });

  it("puts the race week of each goal in its own week, and the taper before it", () => {
    const { weeks } = season();
    expect(weeks.filter((w) => w.raceWeek).map((w) => [w.goal!.name, w.weekStart])).toEqual([
      ["PB Half Marathon", "2027-03-01"],
      ["VBS 2027", "2027-07-19"],
      ["Sgamelaa 2027", "2027-08-23"],
    ]);
    const beforeHalf = weeks.filter((w) => w.goal!.name === "PB Half Marathon" && w.weekStart < "2027-03-01").at(-1)!;
    expect(beforeHalf.phase).toBe("taper");
  });

  it("recovers after each race with easy weeks and no quality, then builds again from less", () => {
    const { weeks } = season();
    const recovery = weeks.filter((w) => w.recovery);
    expect(recovery.map((w) => w.weekStart)).toEqual([
      "2027-03-08",
      "2027-03-15",
      "2027-07-26",
      "2027-08-02",
      "2027-08-30",
      "2027-09-06",
    ]);
    expect(recovery.every((w) => w.targets.quality === 0 && w.cutback)).toBe(true);
    const peak = (name: string) =>
      Math.max(...weeks.filter((w) => w.goal!.name === name && !w.recovery).map((w) => w.targets.goalMin));
    const firstOfVbs = weeks.find((w) => w.goal!.name === "VBS 2027" && !w.recovery)!;
    expect(firstOfVbs.targets.goalMin).toBeLessThan(peak("PB Half Marathon"));
  });

  it("is a trail season where the race is a trail one", () => {
    const { weeks } = season();
    expect(weeks.find((w) => w.goal!.name === "PB Half Marathon")!.goal!.trail).toBe(false);
    expect(weeks.find((w) => w.goal!.name === "VBS 2027")!.goal!.trail).toBe(true);
    const climbs = weeks.filter((w) => w.goal!.name === "VBS 2027" && w.targets.longClimbM);
    expect(climbs.length).toBeGreaterThan(0);
  });

  it("squeezes the mini-build between VBS and Sgamelaa, five weeks apart, and keeps going", () => {
    const { weeks } = season();
    const sgamelaa = weeks.filter((w) => w.goal!.name === "Sgamelaa 2027" && !w.recovery);
    expect(sgamelaa.length).toBeLessThanOrEqual(4);
    expect(sgamelaa.at(-1)!.raceWeek).toBe(true);
    expect(sgamelaa.at(-1)!.targets.goalMin).toBeLessThan(Math.max(...sgamelaa.map((w) => w.targets.goalMin)) + 1);
  });

  it("recovers after the last race from the weeks it had, even when they were all taper", () => {
    const { weeks } = season();
    const after = weeks.filter((w) => w.recovery && w.weekStart > "2027-08-23");
    expect(after.length).toBe(2);
    expect(after.every((w) => w.targets.goalMin > 0 && w.targets.totalMin > 100)).toBe(true);
  });

  it("leaves a race of priority C as a training session, with no segment of its own", () => {
    const c: SeasonGoal = { ...VBS, id: 9, name: "Local 10k", eventDate: "2027-05-09", priority: "C" };
    const { weeks } = buildSeason({ goals: [HALF, c], startDate: "2026-11-09", inputs, fitness });
    expect(weeks.every((w) => w.goal!.name === "PB Half Marathon")).toBe(true);
  });

  it("falls back to a plan without a goal when no race is ahead", () => {
    const { weeks, kind } = buildSeason({ goals: [], startDate: "2026-11-09", inputs, fitness });
    expect(kind).toBe("general");
    expect(weeks.length).toBeGreaterThan(0);
  });

  it("leaves no gap week when races are close, however many recovery weeks fit", () => {
    const monday = (iso: string) => iso;
    for (const gapDays of [7, 14, 21, 28]) {
      const first: SeasonGoal = { ...HALF, id: 1, eventDate: "2027-03-07" }; // Sunday of the week of 1 March
      const second: SeasonGoal = {
        ...VBS,
        id: 2,
        priority: "B",
        eventDate: new Date(Date.parse("2027-03-07T12:00:00Z") + gapDays * 86_400_000).toISOString().slice(0, 10),
      };
      const { weeks } = buildSeason({ goals: [first, second], startDate: "2026-11-09", inputs, fitness });
      weeks.forEach((w, i) => {
        if (i)
          expect(
            Date.parse(`${w.weekStart}T12:00:00Z`) - Date.parse(`${weeks[i - 1].weekStart}T12:00:00Z`),
            `${monday(w.weekStart)} for a ${gapDays}-day gap`,
          ).toBe(7 * 86_400_000);
      });
      expect(weeks.filter((w) => w.raceWeek)).toHaveLength(2);
    }
  });

  it("knows the sport of each segment, a multisport race having none", () => {
    const ride: SeasonGoal = {
      ...VBS,
      id: 5,
      name: "Gran fondo",
      sport: "cycling",
      elevGainM: 1500,
      eventDate: "2027-09-12",
    };
    const multi: SeasonGoal = { ...VBS, id: 6, name: "Triathlon", sport: "multisport", eventDate: "2028-01-23" };
    const { weeks } = buildSeason({ goals: [HALF, ride, multi], startDate: "2026-11-09", inputs, fitness });
    const sports = new Map(weeks.map((w) => [w.goal!.name, w.goal!.sport]));
    expect(sports.get("PB Half Marathon")).toBe("running");
    expect(sports.get("Gran fondo")).toBe("cycling");
    expect(sports.get("Triathlon")).toBeNull();
  });
});
