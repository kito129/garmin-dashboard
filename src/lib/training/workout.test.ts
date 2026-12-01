import { describe, expect, it } from "vitest";
import { trainingPaces } from "./vdot";
import { describeSteps, expandSpec, specSchema, stepsSchema, stepsSeconds, targetFor } from "./workout";

const ctx = { paces: trainingPaces(50), hrBounds: [99, 115, 137, 158, 178, 198] };
const noZones = { paces: trainingPaces(50), hrBounds: null };

describe("expandSpec", () => {
  it("runs easy by heart rate, or by the easy pace band without watch zones", () => {
    const steps = expandSpec({ sport: "running", kind: "easy", min: 45 }, ctx);
    expect(steps).toHaveLength(1);
    expect(steps[0]).toMatchObject({
      kind: "work",
      duration: { type: "time", seconds: 2700 },
      target: { type: "hr", zone: "Z2" },
    });
    expect(describeSteps(steps)).toBe("45' @ Z2 115–137 bpm");
    expect(describeSteps(expandSpec({ sport: "running", kind: "easy", min: 45 }, noZones))).toBe(
      "45' @ E 5:07–5:38/km",
    );
  });

  it("wraps intervals in warm-up and cool-down that fill the planned time", () => {
    const steps = expandSpec(
      { sport: "running", kind: "intervals", min: 55, work: { reps: 5, min: 3, zone: "I", recMin: 2 } },
      ctx,
    );
    expect(steps.map((s) => s.kind)).toEqual(["warmup", "repeat", "cooldown"]);
    expect(stepsSeconds(steps)).toBe(55 * 60);
    expect(describeSteps(steps)).toBe(
      "20' warm-up @ Z2 115–137 bpm · 5× (3' @ I 3:50–4:00/km, 2' recovery @ Z2 115–137 bpm) · 10' cool-down @ Z2 115–137 bpm",
    );
  });

  it("runs everything by heart rate in a trail plan", () => {
    const steps = expandSpec(
      { sport: "running", kind: "intervals", min: 55, work: { reps: 5, min: 3, zone: "I", recMin: 2 } },
      { ...ctx, trail: true },
    );
    expect(describeSteps(steps)).toContain("5× (3' @ Z5 178–198 bpm, 2' recovery @ Z2 115–137 bpm)");
    // Without watch zones there is nothing else to follow than pace.
    expect(targetFor("T", "running", { ...noZones, trail: true })).toMatchObject({ type: "pace", zone: "T" });
  });

  it("sizes distance repeats with their pace", () => {
    const steps = expandSpec(
      { sport: "running", kind: "threshold", min: 50, work: { reps: 2, km: 3, zone: "T", recMin: 3 } },
      ctx,
    );
    const main = steps.find((s) => s.kind === "repeat")!;
    expect(main).toMatchObject({
      reps: 2,
      steps: [{ duration: { type: "distance", meters: 3000 } }, { kind: "recovery" }],
    });
    expect(Math.abs(stepsSeconds(steps) - 50 * 60)).toBeLessThan(90);
  });

  it("uses heart-rate zones off the road and for hills", () => {
    expect(targetFor("Z3", "cycling", ctx)).toEqual({ type: "hr", low: 137, high: 158, zone: "Z3" });
    expect(targetFor("T", "cycling", ctx)).toEqual({ type: "hr", low: 158, high: 178, zone: "Z4" });
    const hills = expandSpec(
      { sport: "running", kind: "hills", min: 50, work: { reps: 8, min: 1.5, zone: "hills", recMin: 2 } },
      ctx,
    );
    expect(describeSteps(hills)).toContain("8× (1:30 @ Z4 158–178 bpm (uphill)");
  });

  it("leaves court and gym sessions without a target", () => {
    expect(expandSpec({ sport: "racket", kind: "match", min: 90 }, ctx)).toEqual([
      { kind: "work", duration: { type: "time", seconds: 5400 } },
    ]);
  });
});

describe("schemas", () => {
  it("rejects a work block without a duration or distance", () => {
    expect(
      specSchema.safeParse({ sport: "running", kind: "intervals", min: 50, work: { reps: 5, zone: "I" } }).success,
    ).toBe(false);
    expect(specSchema.safeParse({ sport: "running", kind: "easy", min: 40 }).success).toBe(true);
  });

  it("specSchema gives readable messages for the typed fields", () => {
    const run = { sport: "running", kind: "intervals", min: 45 } as const;
    const work = { reps: 5, min: 3, zone: "I" } as const;
    const message = (spec: object) => specSchema.safeParse({ ...run, ...spec }).error?.issues[0]?.message;
    expect(message({ min: 4 })).toBe("At least 5 minutes");
    expect(message({ min: 700 })).toBe("At most 600 minutes");
    expect(message({ work: { ...work, reps: 0 } })).toBe("At least 1 repeat");
    expect(message({ work: { ...work, reps: 31 } })).toBe("At most 30 repeats");
    expect(message({ work: { ...work, min: 0 } })).toBe("Each repeat must be above 0");
    expect(message({ work: { ...work, min: 300 } })).toBe("At most 240 minutes");
    expect(message({ work: { reps: 5, km: 150, zone: "I" } })).toBe("At most 100 km");
    expect(message({ work: { ...work, recMin: -1 } })).toBe("The recovery cannot be negative");
    expect(message({ work: { ...work, recMin: 20 } })).toBe("At most 15 minutes");
  });

  it("accepts steps it produced", () => {
    const steps = expandSpec(
      { sport: "running", kind: "intervals", min: 55, work: { reps: 5, min: 3, zone: "I", recMin: 2 } },
      ctx,
    );
    expect(stepsSchema.safeParse(steps).success).toBe(true);
  });
});
