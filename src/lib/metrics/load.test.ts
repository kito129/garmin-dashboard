import { describe, expect, it } from "vitest";
import {
  countByMonth,
  countByWeekday,
  dailyLoads,
  periodStart,
  projectLoadSeries,
  trainingLoadSeries,
  type VolumeInput,
  volumeByPeriod,
  weekdayIndex,
} from "./load";

const run = (startLocal: string, extra: Partial<VolumeInput> = {}): VolumeInput => ({
  startLocal,
  trainingLoad: 100,
  sport: "running",
  distanceM: 10_000,
  movingS: 3600,
  durationS: 3700,
  elevGainM: 50,
  ...extra,
});

describe("trainingLoadSeries", () => {
  it("sums load per day and fills rest days", () => {
    const loads = dailyLoads([run("2026-10-01 08:00:00"), run("2026-10-01 18:00:00", { trainingLoad: 50 })]);
    expect(loads.get("2026-10-01")).toBe(150);

    const series = trainingLoadSeries([run("2026-10-01 08:00:00"), run("2026-10-03 08:00:00")], "2026-10-04");
    expect(series.map((d) => d.load)).toEqual([100, 0, 100, 0]);
  });

  it("moves fatigue faster than fitness and reports form from the previous day", () => {
    const series = trainingLoadSeries([run("2026-10-01 08:00:00")], "2026-10-02");
    const [day1, day2] = series;
    expect(day1.ctl).toBeCloseTo(100 / 42);
    expect(day1.atl).toBeCloseTo(100 / 7);
    expect(day1.tsb).toBe(0);
    expect(day2.tsb).toBeCloseTo(day1.ctl - day1.atl);
    expect(day2.atl).toBeLessThan(day1.atl);
  });

  it("converges to the daily load when training is constant", () => {
    const activities = Array.from({ length: 400 }, (_, i) => {
      const d = new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10);
      return run(`${d} 08:00:00`, { trainingLoad: 60 });
    });
    const last = trainingLoadSeries(activities, "2026-02-04").at(-1)!;
    expect(last.ctl).toBeCloseTo(60, 0);
    expect(last.atl).toBeCloseTo(60, 0);
  });

  it("is empty without any load", () => {
    expect(trainingLoadSeries([run("2026-10-01 08:00:00", { trainingLoad: null })], "2026-10-02")).toEqual([]);
  });
});

describe("periodStart", () => {
  it("uses Monday weeks and calendar months", () => {
    expect(periodStart("2026-10-22 18:00:00", "week")).toBe("2026-10-19"); // Thursday -> Monday
    expect(periodStart("2026-10-19 07:00:00", "week")).toBe("2026-10-19");
    expect(periodStart("2026-10-25 07:00:00", "week")).toBe("2026-10-19"); // Sunday
    expect(periodStart("2026-10-25", "month")).toBe("2026-10-01");
  });
});

describe("volumeByPeriod", () => {
  it("totals each sport per week, keeping empty weeks", () => {
    const { periods, bySport } = volumeByPeriod(
      [
        run("2026-10-05 08:00:00"),
        run("2026-10-06 08:00:00"),
        run("2026-10-20 08:00:00", { sport: "cycling", movingS: 7200 }),
      ],
      "week",
      "time",
      "2026-10-05",
      "2026-10-22",
    );
    expect(periods).toEqual(["2026-10-05", "2026-10-12", "2026-10-19"]);
    expect(bySport.get("running")).toEqual([2, 0, 0]);
    expect(bySport.get("cycling")).toEqual([0, 0, 2]);
  });

  it("rolls months over the year end", () => {
    const { periods } = volumeByPeriod([], "month", "count", "2025-11-15", "2026-01-03");
    expect(periods).toEqual(["2025-11-01", "2025-12-01", "2026-01-01"]);
  });
});

describe("projectLoadSeries", () => {
  it("carries fitness forward with planned load after today, ignoring later real activities", () => {
    const days = projectLoadSeries(
      [
        { startLocal: "2026-10-01 18:00:00", trainingLoad: 100 },
        { startLocal: "2026-10-05 18:00:00", trainingLoad: 999 }, // after "today": not real yet
      ],
      [
        { date: "2026-10-03", load: 80 },
        { date: "2026-10-02", load: 500 }, // before today: already happened (or not), ignored
      ],
      "2026-10-02",
      "2026-10-04",
    );
    expect(days.map((d) => [d.date, d.load, d.projected])).toEqual([
      ["2026-10-01", 100, false],
      ["2026-10-02", 0, false],
      ["2026-10-03", 80, true],
      ["2026-10-04", 0, true],
    ]);
  });
});

describe("weekdayIndex", () => {
  it("counts from Monday", () => {
    expect(weekdayIndex("2026-10-19 07:00:00")).toBe(0);
    expect(weekdayIndex("2026-10-22")).toBe(3);
    expect(weekdayIndex("2026-10-25 08:00:00")).toBe(6);
  });

  it("reads the local wall-clock day, not a time zone's", () => {
    expect(weekdayIndex("2026-10-25 23:30:00")).toBe(6);
    expect(weekdayIndex("2026-10-26 00:10:00")).toBe(0);
  });
});

describe("countByWeekday", () => {
  it("is seven zeros without activities", () => {
    expect(countByWeekday([])).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });

  it("counts every session, Monday first", () => {
    const counts = countByWeekday([
      run("2026-10-19 07:00:00"),
      run("2026-10-19 18:00:00"),
      run("2026-10-21 07:00:00"),
      run("2026-10-25 23:30:00"),
      run("2026-10-26 06:00:00"),
    ]);
    expect(counts).toEqual([3, 0, 1, 0, 0, 0, 1]);
  });
});

describe("countByMonth", () => {
  const sessions = [
    run("2026-10-20 07:00:00"),
    run("2026-10-21 07:00:00", { sport: "cycling" }),
    run("2026-12-01 07:00:00"),
    run("2026-09-30 07:00:00"), // before the range
  ];

  it("counts all sports per month, keeping empty months", () => {
    const months = countByMonth(sessions, "2026-10-15", "2026-12-10");
    expect(months.map((m) => [m.month, m.count])).toEqual([
      ["2026-10-01", 2],
      ["2026-11-01", 0],
      ["2026-12-01", 1],
    ]);
  });

  it("flags the months the range cuts short", () => {
    expect(countByMonth(sessions, "2026-10-15", "2026-12-10").map((m) => m.partial)).toEqual([true, false, true]);
  });

  it("does not flag a range that covers whole months", () => {
    expect(countByMonth(sessions, "2026-10-01", "2026-10-31").map((m) => m.partial)).toEqual([false]);
    expect(countByMonth(sessions, "2026-10-01", "2026-12-31").map((m) => m.partial)).toEqual([false, false, false]);
  });

  it("flags a single month the range covers only part of", () => {
    expect(countByMonth(sessions, "2026-10-10", "2026-10-20").map((m) => m.partial)).toEqual([true]);
  });

  it("rolls over the year end", () => {
    const months = countByMonth([run("2026-12-30 07:00:00"), run("2027-01-02 07:00:00")], "2026-12-01", "2027-01-31");
    expect(months.map((m) => [m.month, m.count])).toEqual([
      ["2026-12-01", 1],
      ["2027-01-01", 1],
    ]);
  });
});
