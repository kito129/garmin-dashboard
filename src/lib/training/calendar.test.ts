import { describe, expect, it } from "vitest";
import type { PlanWeek, WeekActivity, WeekWorkout } from "@/lib/contract/plans";
import { calendarWeeks, dayLoads, defaultAnchor, shiftAnchor } from "@/lib/training/calendar";

describe("calendarWeeks", () => {
  it("for a month returns every Monday that touches it", () => {
    expect(calendarWeeks("2026-12-15", "month")).toEqual([
      "2026-11-30",
      "2026-12-07",
      "2026-12-14",
      "2026-12-21",
      "2026-12-28",
    ]);
  });
  it("for 4 weeks starts at the anchor's week", () => {
    expect(calendarWeeks("2026-12-15", "4w")).toEqual(["2026-12-14", "2026-12-21", "2026-12-28", "2027-01-04"]);
  });
  it("for a week is the anchor's Monday", () => {
    expect(calendarWeeks("2026-12-15", "week")).toEqual(["2026-12-14"]);
  });
  it("a 28-day month starting on Monday has 4 weeks", () => {
    expect(calendarWeeks("2027-02-10", "month")).toEqual(["2027-02-01", "2027-02-08", "2027-02-15", "2027-02-22"]);
  });
  it("a month starting on Sunday has 6 weeks", () => {
    expect(calendarWeeks("2027-08-01", "month")).toHaveLength(6);
    expect(calendarWeeks("2027-08-01", "month")[0]).toBe("2027-07-26");
  });
});

describe("defaultAnchor", () => {
  it("is today, so a month view opens on today's month and not on the week's Monday", () => {
    const anchor = defaultAnchor("2027-01-01", "2026-10-26");
    expect(anchor).toBe("2027-01-01");
    const weeks = calendarWeeks(anchor, "month");
    expect(weeks[0]).toBe("2026-12-28");
    expect(weeks[weeks.length - 1]).toBe("2027-01-25");
  });
  it("is the plan's start for a plan that has not started", () => {
    expect(defaultAnchor("2026-12-26", "2027-04-01")).toBe("2027-04-01");
  });
});

describe("shiftAnchor", () => {
  it("moves by a month from the 31st and across the year", () => {
    expect(shiftAnchor("2027-01-31", "month", 1)).toBe("2027-02-01");
    expect(shiftAnchor("2026-12-15", "month", 1)).toBe("2027-01-01");
    expect(shiftAnchor("2026-12-15", "month", -1)).toBe("2026-11-01");
  });
  it("moves by four weeks or by one", () => {
    expect(shiftAnchor("2026-12-15", "4w", 1)).toBe("2027-01-11");
    expect(shiftAnchor("2026-12-15", "week", -1)).toBe("2026-12-07");
    expect(shiftAnchor("2026-12-15", "4w", -1)).toBe("2026-11-16");
  });
});

describe("dayLoads", () => {
  const dates = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17"];
  const activity = (id: number, date: string, trainingLoad: number | null) =>
    ({ id, date, trainingLoad }) as unknown as WeekActivity;
  const workout = (estLoad: number | null, match: WeekActivity | null = null, state = "planned") =>
    ({ estLoad, state, match: match && { activity: match } }) as unknown as WeekWorkout;
  const week = (byDate: Record<string, { workouts?: WeekWorkout[]; unplanned?: WeekActivity[] }>) =>
    ({
      days: dates.map((date) => ({ date, workouts: [], unplanned: [], ...byDate[date] })),
    }) as unknown as PlanWeek;

  it("counts a matched activity on the day it was done", () => {
    const loads = dayLoads(week({ "2026-12-15": { workouts: [workout(70, activity(1, "2026-12-16", 62))] } }));
    expect(loads["2026-12-15"]).toEqual({ planned: 70, done: 0 });
    expect(loads["2026-12-16"].done).toBe(62);
  });
  it("leaves skipped workouts out of the planned load", () => {
    const loads = dayLoads(week({ "2026-12-14": { workouts: [workout(50, null, "skipped")] } }));
    expect(loads["2026-12-14"].planned).toBe(0);
  });
  it("adds unplanned activities and counts each activity once", () => {
    const shared = activity(2, "2026-12-17", 40);
    const loads = dayLoads(
      week({
        "2026-12-16": { workouts: [workout(40, shared)] },
        "2026-12-17": { workouts: [workout(40, shared)], unplanned: [activity(3, "2026-12-17", 30)] },
      }),
    );
    expect(loads["2026-12-17"].done).toBe(70);
  });
  it("treats a null estLoad or trainingLoad as 0", () => {
    const loads = dayLoads(week({ "2026-12-14": { workouts: [workout(null, activity(4, "2026-12-14", null))] } }));
    expect(loads["2026-12-14"]).toEqual({ planned: 0, done: 0 });
  });
  it("rounds only the final value", () => {
    const loads = dayLoads(
      week({ "2026-12-16": { unplanned: [activity(5, "2026-12-16", 62.4), activity(6, "2026-12-16", 0.3)] } }),
    );
    expect(loads["2026-12-16"].done).toBe(63);
  });
  it("ignores an activity dated outside the week", () => {
    const loads = dayLoads(week({ "2026-12-16": { unplanned: [activity(7, "2026-12-21", 50)] } }));
    expect(Object.keys(loads)).toEqual(dates);
    expect(loads["2026-12-16"].done).toBe(0);
  });
});
