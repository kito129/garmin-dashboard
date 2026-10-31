import { describe, expect, it } from "vitest";
import { formatDuration } from "../metrics/units";
import {
  calibrate,
  detrainingFactor,
  type EffortCandidate,
  estimateLoad,
  intensityOf,
  longestRunGap,
  pickVdot,
  predictTime,
  sessionSeconds,
  trainingPaces,
  vdotFromEffort,
} from "./vdot";

const pace = (mps: number) => formatDuration(1000 / mps);

describe("load calibration", () => {
  const sample = (sport: string, teLabel: string | null, trainingLoad: number, minutes: number, typeKey = sport) => ({
    sport: sport as never,
    typeKey,
    teLabel,
    trainingLoad,
    movingS: minutes * 60,
    durationS: minutes * 60,
  });

  it("groups Garmin's training benefit into three intensities", () => {
    expect(intensityOf("AEROBIC_BASE")).toBe("low");
    expect(intensityOf("LACTATE_THRESHOLD")).toBe("moderate");
    expect(intensityOf("VO2MAX")).toBe("high");
    expect(intensityOf("UNKNOWN")).toBeNull();
  });

  it("counts the whole session for court sports", () => {
    expect(sessionSeconds({ sport: "racket", movingS: 1620, durationS: 5520 })).toBe(5520);
    expect(sessionSeconds({ sport: "running", movingS: 2500, durationS: 2540 })).toBe(2500);
  });

  it("uses the median per minute of your own sessions, ignoring e-bike rides", () => {
    const calib = calibrate([
      sample("running", "AEROBIC_BASE", 100, 50),
      sample("running", "AEROBIC_BASE", 120, 60),
      sample("running", "AEROBIC_BASE", 90, 30),
      sample("running", "VO2MAX", 150, 50),
      sample("cycling", "AEROBIC_BASE", 10, 60, "e_bike_fitness"),
      sample("cycling", "AEROBIC_BASE", 150, 60, "mountain_biking"),
    ]);
    expect(calib.running.low).toEqual({ perMin: 2, n: 3 });
    // One VO2max run is not enough: the median of all runs (2.5) spread by intensity.
    expect(calib.running.high.perMin).toBeCloseTo(2.5 * 1.6, 5);
    // Cycling has a single (non e-bike) ride, so the default table applies.
    expect(calib.cycling.low.perMin).toBeCloseTo(1.6 * 0.8, 5);
    expect(estimateLoad("running", "low", 45 * 60, calib)).toBe(90);
  });
});

describe("VDOT equations", () => {
  it("matches Daniels' tables for known results", () => {
    expect(vdotFromEffort(5000, 20 * 60)).toBeCloseTo(49.8, 1);
    expect(vdotFromEffort(21_097.5, 6016)).toBeCloseTo(45.0, 1); // Warsaw half marathon, 1:40:16
  });

  it("predicts race times", () => {
    expect(Math.abs(predictTime(50, 10_000) - (41 * 60 + 21))).toBeLessThan(15);
    expect(Math.abs(predictTime(50, 42_195) - (3 * 3600 + 10 * 60 + 49))).toBeLessThan(45);
    expect(Math.abs(predictTime(45, 5000) - (21 * 60 + 50))).toBeLessThan(10);
  });

  it("derives the training paces", () => {
    const p = trainingPaces(50);
    expect(pace(p.E.slowMps)).toBe("5:38");
    expect(pace(p.E.fastMps)).toBe("5:07");
    expect(pace((p.T.slowMps + p.T.fastMps) / 2)).toBe("4:15");
    expect(pace(p.I.slowMps)).toBe("4:00");
    expect(pace(p.I.fastMps)).toBe("3:50");
    expect(pace((p.R.slowMps + p.R.fastMps) / 2)).toBe("3:40");
    expect(p.M.fastMps).toBeGreaterThan(p.M.slowMps);
  });
});

describe("detraining", () => {
  it("finds the longest gap between runs, including the open one up to today", () => {
    expect(longestRunGap(["2026-08-21", "2026-09-10"], "2026-08-21", "2026-10-22")).toEqual({ days: 42, start: "2026-09-10", end: "2026-10-22" });
    expect(longestRunGap(["2026-10-01", "2026-10-03"], "2026-10-01", "2026-10-04").days).toBe(2);
  });

  it("can ignore breaks that ended long ago", () => {
    const runs = ["2026-06-01", "2026-06-25", "2026-07-01", "2026-07-08", "2026-07-15", "2026-07-22", "2026-07-29"];
    expect(longestRunGap(runs, "2026-06-01", "2026-07-30").days).toBe(24);
    expect(longestRunGap(runs, "2026-06-01", "2026-07-30", "2026-07-02").days).toBe(7);
  });

  it("loses about 0.3% a day after 5 days, half with cross-training, at most 20%", () => {
    expect(detrainingFactor(4, 0)).toBe(1);
    expect(detrainingFactor(42, 0)).toBeCloseTo(0.889, 3);
    expect(detrainingFactor(42, 3)).toBeCloseTo(0.9445, 4);
    expect(detrainingFactor(200, 0)).toBe(0.8);
  });
});

const effort = (date: string, kind: EffortCandidate["kind"], distanceM: number, timeS: number, activityId = 1): EffortCandidate => ({
  activityId,
  name: null,
  date,
  kind,
  distanceM,
  timeS,
});

describe("pickVdot", () => {
  const runs = ["2026-08-21", "2026-09-10", "2026-10-22"];

  it("takes the best recent effort and adjusts it for time off running", () => {
    const est = pickVdot([effort("2026-08-21", "split", 5000, 23 * 60 + 55), effort("2026-03-22", "race", 21_097.5, 6016)], {
      today: "2026-10-24",
      runDates: runs,
      crossDates: ["2026-09-15", "2026-09-18", "2026-09-22", "2026-09-26", "2026-10-01", "2026-10-04", "2026-10-06", "2026-10-10", "2026-10-13", "2026-10-17"],
    })!;
    expect(est.source?.date).toBe("2026-08-21"); // the March half is outside the 120-day window
    expect(est.confidence).toBe("medium");
    expect(est.measured).toBeCloseTo(40.4, 1); // 5 km in 23:55
    expect(est.detraining?.gapDays).toBe(42);
    expect(est.value).toBeLessThan(est.measured);
  });

  it("prefers races, flags old data as low confidence and ignores a lone glitchy split", () => {
    expect(pickVdot([effort("2026-10-01", "race", 10_000, 45 * 60)], { today: "2026-10-05", runDates: ["2026-10-04"], crossDates: [] })!.confidence).toBe("high");
    expect(pickVdot([effort("2026-03-22", "race", 21_097.5, 6016)], { today: "2026-10-24", runDates: [], crossDates: [] })!.confidence).toBe("low");

    const est = pickVdot([effort("2026-10-01", "split", 5000, 17 * 60, 1), effort("2026-10-02", "split", 5000, 22 * 60, 2)], {
      today: "2026-10-03",
      runDates: ["2026-10-02"],
      crossDates: [],
    })!;
    expect(est.source?.activityId).toBe(2);
  });

  it("returns nothing without any effort in the last year", () => {
    expect(pickVdot([], { today: "2026-10-24", runDates: [], crossDates: [] })).toBeNull();
  });
});
