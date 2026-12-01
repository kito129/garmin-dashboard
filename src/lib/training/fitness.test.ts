import { describe, expect, it } from "vitest";
import type { HealthDay } from "../contract/health";
import type { TrainingActivity } from "../contract/training";
import { effortCandidates, fitnessSnapshot } from "./fitness";

let nextId = 1;
function act(date: string, extra: Partial<TrainingActivity> = {}): TrainingActivity {
  return {
    id: nextId++,
    name: null,
    typeKey: "running",
    sport: "running",
    eventType: null,
    startLocal: `${date} 18:00:00`,
    startUtc: Date.parse(`${date}T16:00:00Z`),
    distanceM: 10_000,
    durationS: 3000,
    movingS: 3000,
    elapsedS: 3000,
    elevGainM: 50,
    elevLossM: 50,
    avgSpeedMps: 3.33,
    maxSpeedMps: null,
    avgHr: null,
    maxHr: null,
    calories: null,
    avgPowerW: null,
    normPowerW: null,
    avgCadence: null,
    aerobicTe: null,
    anaerobicTe: null,
    trainingLoad: 100,
    startLat: null,
    startLon: null,
    locationName: null,
    favorite: false,
    fitStatus: "done",
    gapMps: null,
    teLabel: "AEROBIC_BASE",
    zoneS: null,
    best5k: null,
    best10k: null,
    bestHalf: null,
    bestMarathon: null,
    ...extra,
  };
}

describe("effortCandidates", () => {
  it("uses races and flat road splits, and leaves out trails, treadmills and hilly runs", () => {
    const candidates = effortCandidates([
      act("2026-03-22", { eventType: "race", distanceM: 21_150, durationS: 6016, elevGainM: 40, bestHalf: 6010 }),
      act("2026-08-21", { best5k: 1435 }),
      act("2026-08-30", {
        eventType: "race",
        typeKey: "trail_running",
        distanceM: 25_490,
        elevGainM: 550,
        best5k: 1300,
      }),
      act("2026-09-01", { typeKey: "treadmill_running", best5k: 1200, elevGainM: 0 }),
      act("2026-09-02", { best5k: 1250, elevGainM: 150 }), // 15 m/km
      act("2026-09-03", { cycling: undefined, sport: "cycling", typeKey: "cycling", best5k: 400 } as never),
    ]);
    expect(candidates.map((c) => [c.date, c.kind, c.distanceM])).toEqual([
      ["2026-03-22", "race", 21_097.5], // snapped to the half marathon distance
      ["2026-03-22", "split", 21_097.5],
      ["2026-08-21", "split", 5000],
    ]);
  });

  it("converts a rolling race to its flat equivalent with grade-adjusted speed", () => {
    const [race] = effortCandidates([
      act("2026-10-01", {
        eventType: "race",
        distanceM: 10_000,
        durationS: 3000,
        elevGainM: 100,
        avgSpeedMps: 3.33,
        gapMps: 3.5,
      }),
    ]);
    expect(race.timeS).toBeCloseTo(3000 * (3.33 / 3.5), 3);
  });
});

const health = (date: string, extra: Partial<HealthDay>) =>
  ({
    date,
    restingHr: null,
    hrvLastNight: null,
    hrvStatus: null,
    hrvBalancedLow: null,
    hrvBalancedUpper: null,
    ...extra,
  }) as HealthDay;

describe("fitnessSnapshot", () => {
  it("summarises volume per sport, the longest run, load and recovery", () => {
    const activities = [
      act("2026-10-20", { distanceM: 15_000, movingS: 5400 }),
      act("2026-10-15"),
      act("2026-10-01", { best5k: 1400 }),
      act("2026-10-18", {
        sport: "racket",
        typeKey: "paddelball",
        distanceM: 900,
        movingS: 1600,
        durationS: 5500,
        trainingLoad: 45,
      }),
      act("2026-10-12", { sport: "cycling", typeKey: "e_bike_fitness", distanceM: 30_000, trainingLoad: 10 }),
    ];
    const snap = fitnessSnapshot(
      {
        activities,
        health: [
          health("2026-10-23", {
            restingHr: 50,
            hrvLastNight: 60,
            hrvStatus: "BALANCED",
            hrvBalancedLow: 55,
            hrvBalancedUpper: 70,
          }),
          health("2026-10-24", { restingHr: 52, hrvLastNight: 64 }),
        ],
        zones: null,
      },
      "2026-10-24",
    );
    expect(snap.volume.map((v) => v.sport)).toEqual(["running", "racket"]); // e-bike left out
    expect(snap.volume[0].weeks4.sessionsPerWeek).toBe(0.75);
    expect(snap.volume[1].weeks4.hoursPerWeek).toBeCloseTo(5500 / 3600 / 4, 5);
    expect(snap.longestRun8w).toMatchObject({ km: 15, minutes: 90, date: "2026-10-20" });
    expect(snap.vdot?.source?.date).toBe("2026-10-01");
    expect(snap.paces?.T).toBeDefined();
    expect(snap.predictions.map((p) => p.label)).toEqual(["5K", "10K", "Half marathon", "Marathon"]);
    expect(snap.hrv).toMatchObject({ status: "BALANCED", avg7Ms: 62, baselineLow: 55 });
    expect(snap.restingHr).toEqual({ avg7: 51, avg28: 51 });
    expect(snap.daysSinceLastRun).toBe(4);
    expect(snap.load?.ctl).toBeGreaterThan(0);
  });

  it("uses a manual VDOT when one is set", () => {
    const snap = fitnessSnapshot(
      {
        activities: [act("2026-10-01", { best5k: 1400 })],
        health: [],
        zones: null,
        manualVdot: { value: 47, setAt: "2026-10-24" },
      },
      "2026-10-24",
    );
    expect(snap.vdot).toMatchObject({ value: 47, manual: true, source: null });
  });
});
