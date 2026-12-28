import { describe, expect, it } from "vitest";
import type { RunRow } from "../contract/analysis";
import { planProgressData, WINDOW_DAYS } from "./plan-progress";

let nextId = 1;
function run(date: string, km: number, extra: Partial<RunRow> = {}): RunRow {
  return { id: nextId++, startLocal: `${date} 08:00:00`, distanceM: km * 1000, movingS: km * 360, ...extra } as RunRow;
}

const kpi = (kpis: ReturnType<typeof planProgressData>["kpis"], key: string) => kpis.find((k) => k.key === key)!;
const plan = { startDate: "2026-03-01", endDate: "2026-06-01", activities: [] };

describe("planProgressData", () => {
  it("says how long its windows are", () => {
    expect(planProgressData({ ...plan, rows: [] }, "2026-03-28").windowDays).toBe(WINDOW_DAYS);
  });

  it("gives every now null while the plan has not started", () => {
    const rows = [run("2026-02-10", 10)];
    const { kpis } = planProgressData({ ...plan, rows }, "2026-02-20");
    expect(kpis.map((k) => k.key)).toEqual(["kmPerWeek", "longRunKm", "ef", "pace", "avgHr", "vdot"]);
    expect(kpis.every((k) => k.now === null)).toBe(true);
  });

  it("clips the start window at today, so future days do not dilute it", () => {
    // Today is 20 days into the window [02-01, 03-01): 10 km over 20 days is 3.5 km/week, not 2.5.
    const rows = [run("2026-02-10", 10)];
    const { kpis } = planProgressData({ ...plan, rows }, "2026-02-20");
    expect(kpi(kpis, "kmPerWeek").start).toBeCloseTo(3.5);
    expect(kpi(kpis, "longRunKm").start).toBe(10);
  });

  it("has no start values when today is before the start window", () => {
    const { kpis } = planProgressData({ ...plan, rows: [run("2026-02-10", 10)] }, "2026-01-20");
    expect(kpis.every((k) => k.start === null && k.now === null)).toBe(true);
  });

  it("compares km per week before the plan with the latest four weeks", () => {
    // 40 km in the 28 days before the start is 10 km/week; 80 km in the 28 days up to today is 20.
    const rows = [run("2026-02-10", 20), run("2026-02-20", 20), run("2026-03-05", 40), run("2026-03-25", 40)];
    const { kpis } = planProgressData({ ...plan, rows }, "2026-03-28");
    expect(kpi(kpis, "kmPerWeek")).toEqual({ key: "kmPerWeek", start: 10, now: 20, better: "up" });
    expect(kpi(kpis, "longRunKm")).toMatchObject({ start: 20, now: 40 });
  });

  it("uses a window of 10 days for a plan started 10 days ago", () => {
    const rows = [run("2026-03-02", 10)];
    const { kpis } = planProgressData({ ...plan, rows }, "2026-03-10");
    expect(kpi(kpis, "kmPerWeek").now).toBeCloseTo(7);
  });

  it("clips the now window at the plan's end", () => {
    const rows = [run("2026-03-02", 10), run("2026-06-10", 50)];
    const { kpis } = planProgressData(
      { startDate: "2026-03-01", endDate: "2026-03-14", rows, activities: [] },
      "2026-06-20",
    );
    expect(kpi(kpis, "kmPerWeek").now).toBe(5);
    expect(kpi(kpis, "longRunKm").now).toBe(10);
  });

  it("has 0 km per week for a window without runs and null for the rest", () => {
    const { kpis } = planProgressData({ ...plan, rows: [run("2026-03-05", 10)] }, "2026-03-10");
    expect(kpi(kpis, "kmPerWeek").start).toBe(0);
    for (const key of ["longRunKm", "ef", "pace", "avgHr"]) expect(kpi(kpis, key).start).toBeNull();
  });

  it("takes medians of ef and heart rate, pace from total distance over total time, and the direction", () => {
    const easy = { teLabel: "AEROBIC_BASE" };
    const rows = [
      run("2026-02-10", 10, { ...easy, ef: 1.0, avgHr: 150, movingS: 3600 }),
      run("2026-02-12", 10, { teLabel: "RECOVERY", ef: 2.0, avgHr: 160, movingS: 3000 }),
      run("2026-02-14", 5, { ...easy, ef: null, avgHr: null, movingS: null }),
    ];
    const { kpis } = planProgressData({ ...plan, rows }, "2026-03-10");
    expect(kpi(kpis, "ef")).toMatchObject({ start: 1.5, better: "up" });
    expect(kpi(kpis, "avgHr")).toMatchObject({ start: 155, better: "down" });
    // 20 km in 6600 s: 330 s/km. The run without a moving time is left out.
    expect(kpi(kpis, "pace")).toMatchObject({ start: 330, better: "down" });
    expect(kpi(kpis, "longRunKm").start).toBe(10);
    expect(kpi(kpis, "vdot").better).toBe("up");
  });

  it("takes ef, heart rate and pace from easy runs only, and km and the longest run from every run", () => {
    const rows = [
      run("2026-02-10", 12, { teLabel: "TEMPO", ef: 1.2, avgHr: 165, movingS: 2400 }),
      run("2026-02-12", 8, { teLabel: "AEROBIC_BASE", ef: 1.6, avgHr: 145, movingS: 3000 }),
      run("2026-02-14", 6, { teLabel: null, ef: 1.4, avgHr: 150, movingS: 2400 }),
    ];
    const { kpis } = planProgressData({ ...plan, rows }, "2026-03-10");
    expect(kpi(kpis, "avgHr").start).toBe(145);
    expect(kpi(kpis, "ef").start).toBe(1.6);
    // 8 km in 3000 s: 375 s/km.
    expect(kpi(kpis, "pace").start).toBe(375);
    expect(kpi(kpis, "longRunKm").start).toBe(12);
    expect(kpi(kpis, "kmPerWeek").start).toBeCloseTo(26 / 4);
  });

  it("counts the runs and the easy runs of each window", () => {
    const rows = [
      run("2026-02-01", 5, { teLabel: "TEMPO" }),
      run("2026-02-28", 5, { teLabel: "RECOVERY" }),
      run("2026-03-01", 5, { teLabel: "AEROBIC_BASE" }),
      run("2026-03-10", 5, { teLabel: "AEROBIC_BASE" }),
      run("2026-03-20", 5, { teLabel: "VO2MAX" }),
      run("2026-03-29", 5),
    ];
    const { startWindow, nowWindow } = planProgressData({ ...plan, rows }, "2026-03-28");
    expect(startWindow).toEqual({ from: "2026-02-01", to: "2026-02-28", days: 28, runs: 2, easyRuns: 1 });
    expect(nowWindow).toEqual({ from: "2026-03-01", to: "2026-03-28", days: 28, runs: 3, easyRuns: 2 });
  });

  it("sizes the windows by the days they cover: a clipped start window, none before the plan", () => {
    const { startWindow, nowWindow } = planProgressData({ ...plan, rows: [] }, "2026-02-20");
    expect(startWindow).toMatchObject({ from: "2026-02-01", to: "2026-02-20", days: 20, runs: 0 });
    expect(nowWindow).toMatchObject({ days: 0, runs: 0, easyRuns: 0 });
  });

  it("does not scale one day to a week: a 1-day now window with a 15 km run is 15 km per week", () => {
    const { kpis, nowWindow } = planProgressData({ ...plan, rows: [run("2026-03-01", 15)] }, "2026-03-01");
    expect(nowWindow.days).toBe(1);
    expect(kpi(kpis, "kmPerWeek").now).toBe(15);
  });
});
