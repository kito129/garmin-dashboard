import { describe, expect, it } from "vitest";
import type { HealthDay } from "../queries/health";
import type { PlanWeek } from "../queries/planning";
import { readinessFlags } from "./review";

const day = (date: string, extra: Partial<HealthDay>) => ({ date, restingHr: null, hrvStatus: null, ...extra }) as HealthDay;
const week = (states: string[]) =>
  ({
    days: [{ date: "2026-10-19", workouts: states.map((state, i) => ({ title: `W${i}`, kind: "intervals", intensity: "high", state })), unplanned: [] }],
  }) as unknown as PlanWeek;

describe("readinessFlags", () => {
  it("flags missed key sessions, low HRV, heavy fatigue and a raised resting heart rate", () => {
    const health = [
      ...Array.from({ length: 10 }, (_, i) => day(`2026-10-${String(10 + i).padStart(2, "0")}`, { restingHr: 50 })),
      day("2026-10-20", { restingHr: 57, hrvStatus: "LOW" }),
      day("2026-10-21", { restingHr: 58, hrvStatus: "UNBALANCED" }),
      day("2026-10-22", { restingHr: 57, hrvStatus: "LOW" }),
    ];
    expect(readinessFlags(week(["missed", "done"]), health, -35).map((f) => f.code)).toEqual(["missed-key", "hrv-low", "tsb-low", "resting-hr-up"]);
  });

  it("stays quiet when all is well", () => {
    expect(readinessFlags(week(["done"]), [day("2026-10-20", { restingHr: 50, hrvStatus: "BALANCED" })], 5)).toEqual([]);
  });
});
