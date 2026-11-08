import { describe, expect, it } from "vitest";
import { type RationaleBase, workoutRationale } from "./rationale";
import type { DraftWorkout } from "./validate";

const base: RationaleBase = {
  phase: "build",
  week: { index: 12, of: 46 },
  race: { name: "PB Half Marathon", weeksTo: 5 },
  model: "pyramidal",
  lowShare: 0.75,
  load: { ctl: 46, tsb: -8, ratio: 1.1 },
  hrvStatus: "BALANCED",
  injury: null,
  runCapMin: null,
  longTargetMin: 75,
  longClimbM: null,
};
const draft = (
  kind: string,
  sport: DraftWorkout["sport"] = "running",
  extra: Partial<DraftWorkout> = {},
): DraftWorkout => ({
  date: "2027-01-19",
  sport,
  kind,
  title: kind,
  durationS: 3600,
  intensity: kind === "easy" || kind === "long" ? "low" : "high",
  fixed: false,
  ...extra,
});

describe("workoutRationale", () => {
  it("explains a long run with the race it builds toward and the numbers behind it", () => {
    const r = workoutRationale(draft("long"), base);
    expect(r.purpose).toMatch(/PB Half Marathon/);
    expect(r.by).toBe("template");
    expect(r.metrics).toMatchObject({
      phase: "build",
      "weeks to race": 5,
      model: "Pyramidal",
      "long run target": "75 min",
      fitness: 46,
      form: -8,
    });
  });

  it("explains an easy run with the model's easy share", () => {
    expect(workoutRationale(draft("easy"), base).purpose).toMatch(/75%/);
  });

  it("names the knee and the cap while recovering from an injury", () => {
    const hurt = { ...base, injury: "left knee: iliotibial band syndrome", runCapMin: 46 };
    expect(workoutRationale(draft("long"), hurt).metrics["run cap"]).toBe("46 min");
    expect(workoutRationale(draft("strength", "strength"), hurt).purpose).toMatch(/hip|glute/i);
  });

  it("keeps the AI's own reason when it gives one", () => {
    const r = workoutRationale(draft("threshold", "running", { why: "Threshold to lift race pace" }), base);
    expect(r).toMatchObject({ text: "Threshold to lift race pace", by: "ai" });
  });

  it("gives a reason for every kind of session the templates write", () => {
    for (const [kind, sport] of [
      ["hills", "running"],
      ["intervals", "running"],
      ["tempo", "running"],
      ["recovery", "running"],
      ["easy", "swimming"],
      ["easy", "hiking"],
      ["match", "racket"],
      ["mobility", "mindbody"],
      ["race", "running"],
    ] as const) {
      expect(workoutRationale(draft(kind, sport), base).purpose.length).toBeGreaterThan(10);
    }
  });

  it("names the knee only for a knee injury", () => {
    const achilles = { ...base, injury: "left achilles: tendinopathy" };
    expect(workoutRationale(draft("strength", "strength"), achilles).purpose).not.toMatch(/knee/);
  });
});
