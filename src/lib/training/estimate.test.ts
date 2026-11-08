import { describe, expect, it } from "vitest";
import { calibrate, estimateLoad, intensityOf, sessionSeconds } from "./estimate";

const sample = (sport: string, teLabel: string | null, trainingLoad: number, minutes: number, typeKey = sport) => ({
  sport: sport as never,
  typeKey,
  teLabel,
  trainingLoad,
  movingS: minutes * 60,
  durationS: minutes * 60,
});

describe("load calibration", () => {
  it("groups Garmin's training benefit into three intensities", () => {
    expect(intensityOf("AEROBIC_BASE")).toBe("low");
    expect(intensityOf("LACTATE_THRESHOLD")).toBe("moderate");
    expect(intensityOf("VO2MAX")).toBe("high");
    expect(intensityOf("UNKNOWN")).toBeNull();
  });

  it("counts the whole session for court sports", () => {
    expect(sessionSeconds({ sport: "racket", movingS: 1620, durationS: 5520 })).toBe(5520);
    expect(sessionSeconds({ sport: "running", movingS: 2500, durationS: 2540 })).toBe(2500);
    expect(sessionSeconds({ sport: "swimming", movingS: 1300, durationS: 2640 })).toBe(2640); // rests at the wall are part of a pool session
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
