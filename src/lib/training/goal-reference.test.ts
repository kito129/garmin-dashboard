import { describe, expect, it } from "vitest";
import {
  bestSimilar,
  compareGoal,
  nameTokens,
  type RefActivity,
  type RefGoal,
  suggestReference,
  suggestResult,
  targetFromNotes,
} from "./goal-reference";

// The races you ran in 2026 (from the production data) and the goals for 2027.
const race = (
  id: number,
  name: string,
  date: string,
  durationS: number,
  distanceM: number,
  elevGainM: number,
  sport: RefActivity["sport"] = "running",
  eventType = "race",
): RefActivity => ({
  id,
  name,
  sport,
  startLocal: `${date} 09:00:00`,
  distanceM,
  durationS,
  elevGainM,
  eventType,
  trainingLoad: 150,
});
const WARSAW = race(1, "Warsaw Half Marathon", "2026-03-22", 6016, 21_300, 70);
const VBS_2026 = race(2, "VBS", "2026-07-26", 15_180, 20_200, 1855, "running", "uncategorized");
const SGAMELAA_2026 = race(3, "Sgamelaa", "2026-08-30", 8520, 25_500, 550);
const MONSCERA = race(4, "Tour del Monscera Race", "2026-07-04", 7320, 14_600, 841, "running", "uncategorized");
const activities = [WARSAW, VBS_2026, SGAMELAA_2026, MONSCERA];

const goal = (over: Partial<RefGoal>): RefGoal => ({
  id: 1,
  name: "Goal",
  sport: "running",
  eventDate: "2027-08-29",
  distanceM: null,
  elevGainM: null,
  targetTimeS: null,
  notes: null,
  referenceActivityId: null,
  resultActivityId: null,
  ...over,
});
const SGAMELAA = goal({
  name: "Sgamelaa 2027",
  eventDate: "2027-08-29",
  distanceM: 26_000,
  elevGainM: 530,
  notes: "goals TOP 50",
});
const VBS = goal({
  id: 2,
  name: "VBS 2027",
  eventDate: "2027-07-25",
  distanceM: 20_230,
  elevGainM: 1855,
  notes: "-30min 2026",
});
const HALF = goal({
  id: 3,
  name: "PB Half Marathon",
  eventDate: "2027-03-01",
  distanceM: 21_142,
  elevGainM: 200,
  targetTimeS: 5580,
});
const TODAY = "2026-11-08";

describe("nameTokens", () => {
  it("keeps the distinctive words, not years or generic ones", () => {
    expect(nameTokens("Sgamelaa 2027")).toEqual(["sgamelaa"]);
    expect(nameTokens("PB Half Marathon")).toEqual([]);
    expect(nameTokens("Tour del Monscera Race")).toEqual(["tour", "monscera"]);
  });
});

describe("suggestReference", () => {
  it("finds last year's edition by name and time of year", () => {
    expect(suggestReference(SGAMELAA, activities, TODAY)?.activity.id).toBe(3);
    expect(suggestReference(VBS, activities, TODAY)?.activity.id).toBe(2);
    expect(suggestReference(SGAMELAA, activities, TODAY)?.reasons).toContain("same time of year");
  });

  it("does not take a race of a different name and distance", () => {
    expect(
      suggestReference(
        goal({ name: "Trofeo Kima", eventDate: "2027-09-04", distanceM: 52_000, elevGainM: 4000 }),
        activities,
        TODAY,
      ),
    ).toBeNull();
  });

  it("ignores activities after the goal or in the future", () => {
    expect(suggestReference(goal({ ...SGAMELAA, eventDate: "2026-08-01" }), activities, TODAY)).toBeNull();
  });
});

describe("compareGoal", () => {
  it("reads VBS 2027 against VBS 2026 with the target from the notes (-30 min)", () => {
    const c = compareGoal(VBS, activities, TODAY, 41);
    expect(c.source).toBe("suggested");
    expect(c.reference).toMatchObject({ activityId: 2, timeS: 15_180, date: "2026-07-26" });
    expect(c.target).toEqual({ timeS: 15_180 - 1800, from: "notes" });
    expect(c.gapS).toBe(1800);
    expect(c.predictedS).toBeGreaterThan(0);
    expect(c.form?.now.vdot).toBe(41);
  });

  it("has no target for Sgamelaa when only a placing is noted, but still gives the reference and a prediction", () => {
    const c = compareGoal(SGAMELAA, activities, TODAY, 41);
    expect(c.reference?.timeS).toBe(8520);
    expect(c.target).toBeNull();
    expect(c.gapS).toBeNull();
    expect(c.predictedS).not.toBeNull();
  });

  it("uses the goal's own target and the best similar race for a half marathon still to be chosen", () => {
    expect(bestSimilar(HALF, activities, TODAY)?.id).toBe(1);
    const c = compareGoal(HALF, activities, TODAY, 41);
    expect(c.source).toBe("best-similar");
    expect(c.reference?.timeS).toBe(6016);
    expect(c.target).toEqual({ timeS: 5580, from: "goal" });
    expect(c.gapS).toBe(436);
  });

  it("lets a chosen reference win over the suggestion", () => {
    const c = compareGoal({ ...SGAMELAA, referenceActivityId: 1 }, activities, TODAY, 41);
    expect(c.source).toBe("chosen");
    expect(c.reference?.activityId).toBe(1);
  });

  it("compares fitness on the reference day with today's", () => {
    const history = [
      ...activities,
      race(10, "Easy", "2026-06-01", 3000, 8000, 50, "running", "uncategorized"),
      race(11, "Easy", "2026-09-01", 3000, 8000, 50, "running", "uncategorized"),
    ];
    const c = compareGoal(VBS, history, TODAY, 41);
    expect(c.form?.then.ctl).not.toBeNull();
    expect(c.form?.now.ctl).not.toBeNull();
  });
});

describe("targetFromNotes and results", () => {
  it("reads minutes faster than the reference", () => {
    expect(targetFromNotes("-30min 2026", 15_180)).toBe(13_380);
    expect(targetFromNotes("goals TOP 50", 8520)).toBeNull();
    expect(targetFromNotes("-600 min", 8520)).toBeNull();
  });

  it("suggests the race itself as the result once it has been run", () => {
    const sgamelaa2026 = goal({ name: "Sgamelaa 2026", eventDate: "2026-08-30", distanceM: 26_000 });
    expect(suggestResult(sgamelaa2026, activities, TODAY)?.id).toBe(3);
    expect(suggestResult(SGAMELAA, activities, TODAY)).toBeNull(); // in the future
    expect(suggestResult({ ...sgamelaa2026, resultActivityId: 3 }, activities, TODAY)).toBeNull();
  });
});
