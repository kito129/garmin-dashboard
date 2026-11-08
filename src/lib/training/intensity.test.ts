import { describe, expect, it } from "vitest";
import { intensityDistribution, itemSplit, lowShare } from "./intensity";
import { validateWeek } from "./validate";

describe("itemSplit", () => {
  it("splits done time by heart-rate zone", () => {
    expect(itemSplit({ sport: "running", kind: "easy", seconds: 600, zoneS: [0, 300, 100, 100, 100] })).toEqual({
      low: 300,
      moderate: 100,
      high: 200,
    });
  });

  it("counts only the main set of a structured session as hard", () => {
    const s = itemSplit({
      sport: "running",
      kind: "intervals",
      seconds: 3000,
      intensity: "high",
      spec: { sport: "running", kind: "intervals", min: 50, work: { reps: 5, min: 3, zone: "I", recMin: 2 } },
    });
    expect(s).toEqual({ low: 2100, moderate: 0, high: 900 });
  });

  it("falls back to the planned intensity, then Garmin's label, else nothing", () => {
    expect(itemSplit({ sport: "running", kind: "tempo", seconds: 1200, intensity: "moderate" })).toEqual({
      low: 0,
      moderate: 1200,
      high: 0,
    });
    expect(itemSplit({ sport: "cycling", kind: "easy", seconds: 600, teLabel: "AEROBIC_BASE" })).toEqual({
      low: 600,
      moderate: 0,
      high: 0,
    });
    expect(itemSplit({ sport: "racket", kind: "match", seconds: 600 })).toBeNull();
  });
});

describe("intensityDistribution", () => {
  const items = [
    { sport: "running" as const, kind: "easy", seconds: 3600, intensity: "low" as const },
    { sport: "racket" as const, kind: "match", seconds: 5400, intensity: "high" as const, fixed: true },
    { sport: "strength" as const, kind: "strength", seconds: 1800, intensity: "moderate" as const },
    { sport: "racket" as const, kind: "match", seconds: 600 },
  ];

  it("leaves out gym and mat time, and fixed sessions on request", () => {
    expect(intensityDistribution(items)).toEqual({ split: { low: 3600, moderate: 0, high: 5400 }, unratedS: 600 });
    expect(intensityDistribution(items, { includeFixed: false }).split).toEqual({ low: 3600, moderate: 0, high: 0 });
    expect(lowShare({ low: 3, moderate: 1, high: 0 })).toBe(0.75);
    expect(lowShare({ low: 0, moderate: 0, high: 0 })).toBeNull();
  });

  it("is the rule validate.ts warns with", () => {
    const week = {
      index: 1,
      weekStart: "2026-11-09",
      phase: "base" as const,
      cutback: false,
      raceWeek: false,
      targets: {
        totalMin: 120,
        goalMin: 120,
        longMin: 60,
        longClimbM: null,
        quality: 1,
        strength: { sessions: 0, min: 0 },
        mobility: { sessions: 0, min: 0 },
        support: {},
        fixedMin: 0,
      },
      gen: "template" as const,
    };
    const draft = (date: string, kind: string, min: number, intensity: "low" | "moderate" | "high") => ({
      date,
      sport: "running" as const,
      kind,
      title: kind,
      durationS: min * 60,
      intensity,
      fixed: false,
    });
    const inputs = {
      availability: [90, 90, 90, 90, 90, 90, 90],
      longDay: 6,
      support: [],
      strength: 0,
      mobility: 0,
      fixed: [],
      constraints: "",
    };
    const ctx = { week, inputs, goalSport: "running" as const, previousLongMin: null, peakLongMin: null, race: null };
    const warn = (w: ReturnType<typeof draft>[]) =>
      validateWeek(w, ctx).warnings.filter((x) => x.includes("endurance time"));
    expect(warn([draft("2026-11-10", "easy", 60, "low"), draft("2026-11-12", "tempo", 20, "moderate")])).toEqual([
      "25% of the endurance time is moderate or hard (aim for at most 20%).",
    ]);
    expect(warn([draft("2026-11-10", "easy", 80, "low"), draft("2026-11-12", "tempo", 20, "moderate")])).toEqual([]);
  });
});
