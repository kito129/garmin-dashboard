import { describe, expect, it } from "vitest";
import { initialForm, mapPath, workoutForm } from "./workout";

const blank = initialForm(undefined, "2026-11-20");
const parse = (patch: object) => workoutForm.safeParse({ ...blank, ...patch });

describe("workoutForm", () => {
  it("workoutForm builds a structured run spec", () => {
    const r = parse({ kind: "intervals", title: " Intervals run ", structured: true, distanceKm: "10.5" });
    expect(r.data).toEqual({
      date: "2026-11-20",
      sport: "running",
      kind: "intervals",
      title: "Intervals run",
      description: null,
      spec: { sport: "running", kind: "intervals", min: 45, work: { reps: 5, min: 3, zone: "I", recMin: 2 } },
      durationS: 2700,
      distanceM: 10_500,
      intensity: "low",
      fixed: false,
      activityId: null,
    });
  });

  it("workoutForm drops work for strength", () => {
    const r = parse({ sport: "strength", kind: "strength", structured: true });
    expect(r.data?.spec).toEqual({ sport: "strength", kind: "strength", min: 45 });
  });

  it("workoutForm falls back to the default title", () => {
    expect(parse({ title: "  ", kind: "long" }).data?.title).toBe("Long run");
  });

  it("workoutForm reports 700 minutes on minutes", () => {
    const r = parse({ minutes: "700" });
    expect(r.error?.issues[0]).toMatchObject({ path: ["minutes"], message: "At most 600 minutes" });
  });

  it("workoutForm reports under 5 minutes on minutes", () => {
    const r = parse({ minutes: "3" });
    expect(r.error?.issues[0]).toMatchObject({ path: ["minutes"], message: "At least 5 minutes" });
  });

  it("workoutForm reports the main set and distance on their fields", () => {
    const path = (patch: object) => parse({ structured: true, ...patch }).error?.issues[0]?.path;
    expect(path({ reps: "31" })).toEqual(["reps"]);
    expect(path({ workBy: "km", workValue: "150" })).toEqual(["workValue"]);
    expect(path({ recMin: "20" })).toEqual(["recMin"]);
    expect(path({ distanceKm: "0" })).toEqual(["distanceKm"]);
    expect(path({ title: "x".repeat(81) })).toEqual(["title"]);
    expect(path({ date: "" })).toEqual(["date"]);
  });

  it("workoutForm never sends status", () => {
    const r = parse({});
    expect(r.success).toBe(true);
    expect(r.data).not.toHaveProperty("status");
  });

  it("mapPath takes the longest known prefix, else root", () => {
    expect(mapPath(["spec", "work", "km"])).toEqual(["workValue"]);
    expect(mapPath(["spec", "min"])).toEqual(["minutes"]);
    expect(mapPath(["spec", "work"])).toEqual(["root"]);
    expect(mapPath(["date"])).toEqual(["date"]);
    expect(mapPath(["steps", 0])).toEqual(["root"]);
  });
});
