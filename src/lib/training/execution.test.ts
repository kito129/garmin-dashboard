import { describe, expect, it } from "vitest";
import { actualIntensity, scoreExecution } from "./execution";

const min = (m: number) => m * 60;
// Zone minutes as Garmin reports them (seconds in Z1..Z5).
const zones = (...m: number[]) => m.map(min);

describe("scoreExecution", () => {
  it("marks down an easy run done in zone 4 and says why (6 Nov 2026)", () => {
    const e = scoreExecution(
      { sport: "running", kind: "easy", intensity: "low", durationS: min(30) },
      { sport: "running", seconds: min(40), zoneS: zones(0, 2, 13, 23, 0), teLabel: "TEMPO" },
    );
    expect(e.volume).toBeGreaterThan(0.9);
    expect(e.intensity!).toBeLessThan(0.35);
    expect(e.score).toBeLessThan(75);
    expect(e.notes.join(" ")).toMatch(/Meant easy, done as tempo/);
  });

  it("gives full marks to an easy run kept in zones 1-2", () => {
    const e = scoreExecution(
      { sport: "running", kind: "easy", intensity: "low", durationS: min(45) },
      { sport: "running", seconds: min(46), zoneS: zones(5, 38, 3, 0, 0) },
    );
    expect(e.score).toBe(100);
    expect(e.notes).toEqual([]);
  });

  it("finds a hills session done as a flat tempo run lacking (3 Nov 2026)", () => {
    const e = scoreExecution(
      { sport: "running", kind: "hills", intensity: "high", durationS: min(30) },
      {
        sport: "running",
        seconds: min(33),
        distanceM: 6000,
        elevGainM: 43,
        zoneS: zones(0, 7, 4, 18, 4),
        teLabel: "TEMPO",
      },
    );
    expect(e.intensity).toBe(1);
    expect(e.specificity).toBeLessThan(0.5);
    expect(e.notes.join(" ")).toMatch(/Quality not reached/);
    expect(e.notes.join(" ")).toMatch(/Hills asked/);
  });

  it("holds nothing against a quality session Garmin could not rate", () => {
    const e = scoreExecution(
      { sport: "running", kind: "intervals", intensity: "high", durationS: min(50) },
      { sport: "running", seconds: min(50), teLabel: "UNKNOWN" },
    );
    expect(e.specificity).toBe(1);
    expect(e.notes).toEqual([]);
  });

  it("does not punish a threshold session Garmin labels lactate threshold", () => {
    const e = scoreExecution(
      { sport: "running", kind: "threshold", intensity: "high", durationS: min(50) },
      { sport: "running", seconds: min(50), teLabel: "LACTATE_THRESHOLD" },
    );
    expect(e.score).toBe(100);
  });

  it("scores a stand-in by load and by how specific it is", () => {
    const e = scoreExecution(
      { sport: "running", kind: "long", intensity: "low", durationS: min(35), estLoad: 84 },
      {
        sport: "hiking",
        seconds: min(443),
        trainingLoad: 106,
        elevGainM: 1437,
        zoneS: zones(10, 134, 92, 5, 0),
        name: "Antrona Schieranco Hiking",
      },
      0.7,
    );
    expect(e.ratio).toBeCloseTo(106 / 84, 5);
    expect(e.volume).toBe(1);
    expect(e.specificity).toBe(0.7);
    expect(e.standIn).toMatch(/^Antrona Schieranco Hiking for a planned running long/);
    expect(e.notes).toEqual([]);
  });

  it("leaves intensity out for padel and yoga", () => {
    const e = scoreExecution(
      { sport: "mindbody", kind: "mobility", intensity: "low", durationS: min(20) },
      { sport: "mindbody", seconds: min(35) },
    );
    expect(e.intensity).toBeNull();
    expect(e.score).toBeGreaterThanOrEqual(95); // 35' for a 20' slot: more is barely a fault
  });

  it("scales volume: a bit off is fine, half is half", () => {
    const run = (m: number) =>
      scoreExecution(
        { sport: "running", kind: "easy", intensity: "low", durationS: min(60) },
        { sport: "running", seconds: min(m) },
      );
    expect(run(55).volume).toBe(1);
    expect(run(85).volume).toBe(1);
    expect(run(150).volume).toBeCloseTo(0.75, 5);
    expect(run(27).volume).toBeCloseTo(0.5, 5);
  });
});

describe("actualIntensity", () => {
  it("reads zones first, then Garmin's label", () => {
    expect(actualIntensity({ zoneS: zones(5, 40, 3, 0, 0) })).toBe("low");
    expect(actualIntensity({ zoneS: zones(0, 18, 23, 0, 0) })).toBe("moderate");
    expect(actualIntensity({ zoneS: null, teLabel: "VO2MAX" })).toBe("high");
    expect(actualIntensity({ zoneS: null, teLabel: "UNKNOWN" })).toBeNull();
  });
});
