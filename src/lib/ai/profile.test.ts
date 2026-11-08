import { describe, expect, it } from "vitest";
import type { FitnessSnapshot } from "../training/fitness";
import { trainingPaces } from "../training/vdot";
import { athleteProfile } from "./profile";

const snapshot = (extra: Partial<FitnessSnapshot>): FitnessSnapshot => ({
  asOf: "2026-10-24",
  vdot: null,
  predictions: [],
  paces: null,
  zones: null,
  volume: [],
  longestRun8w: null,
  load: null,
  hrv: null,
  restingHr: null,
  daysSinceLastRun: null,
  longestRunGap90d: null,
  ...extra,
});

const week = (hours: number) => ({ hoursPerWeek: hours, kmPerWeek: 0, sessionsPerWeek: 1, loadPerWeek: 0 });

describe("athleteProfile", () => {
  it("summarises sports, VDOT paces and heart-rate zones", () => {
    const profile = athleteProfile(
      snapshot({
        vdot: {
          value: 45,
          measured: 47.2,
          confidence: "medium",
          source: null,
          detraining: { gapDays: 20, factor: 0.95 },
          manual: false,
        },
        paces: trainingPaces(50),
        zones: { hrBounds: [99, 115, 137, 158, 178, 198], maxHr: 198, thresholdHr: 179, restingHr: 53, ftpW: 320 },
        volume: [
          { sport: "running", weeks4: week(3), weeks8: week(2.94) },
          { sport: "racket", weeks4: week(1.5), weeks8: week(1.5) },
          { sport: "strength", weeks4: week(0), weeks8: week(0.02) },
        ],
        longestRun8w: { activityId: 1, date: "2026-10-12", km: 18.24, minutes: 101.4 },
      }),
    );
    expect(profile).toEqual({
      weeklyHoursLast8w: { Running: 2.9, "Racket sports": 1.5 },
      runningVdot: 45,
      vdotNote: "lowered from 47.2 for 20 days without running",
      runPacesPerKm: { E: "5:07-5:38", M: expect.any(String), T: "4:10-4:20", I: "3:50-4:00", R: "3:35-3:45" },
      hrZonesBpm: { z1: "99-115", z2: "115-137", z3: "137-158", z4: "158-178", z5: "178-198" },
      maxHr: 198,
      thresholdHr: 179,
      longestRunLast8w: "18.2 km, 101 min (2026-10-12)",
    });
  });

  it("leaves out what is unknown", () => {
    expect(athleteProfile(snapshot({}))).toEqual({ weeklyHoursLast8w: {} });
  });
});
