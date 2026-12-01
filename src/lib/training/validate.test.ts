import { describe, expect, it } from "vitest";
import type { PlanInputs } from "../contract/plans";
import type { SkeletonWeek } from "./skeleton";
import { resolveParams } from "./plan-params";
import { type DraftWorkout, validateWeek, type ValidationContext } from "./validate";

const week: SkeletonWeek = {
  index: 6,
  weekStart: "2027-05-10",
  phase: "build",
  cutback: false,
  raceWeek: false,
  targets: {
    totalMin: 500,
    goalMin: 200,
    longMin: 80,
    longClimbM: null,
    quality: 2,
    strength: { sessions: 1, min: 30 },
    mobility: { sessions: 0, min: 20 },
    support: {},
    fixedMin: 90,
  },
  gen: "pending",
};
const inputs: PlanInputs = {
  availability: [60, 120, 0, 90, 60, 150, 180],
  longDay: 6,
  support: [],
  strength: 1,
  mobility: 0,
  fixed: [{ day: 1, sport: "racket", kind: "match", title: "Padel", minutes: 90, intensity: "high" }],
  constraints: "",
};
const ctx = (extra: Partial<ValidationContext> = {}): ValidationContext => ({
  week,
  inputs,
  goalSport: "running",
  previousLongMin: 70,
  peakLongMin: null,
  race: null,
  ...extra,
});

const run = (day: number, kind: string, min: number, extra: Partial<DraftWorkout> = {}): DraftWorkout => ({
  date: `2027-05-${String(10 + day).padStart(2, "0")}`,
  sport: "running",
  kind,
  title: `${kind} run`,
  durationS: min * 60,
  intensity: kind === "easy" || kind === "long" ? "low" : "high",
  fixed: false,
  ...extra,
});
const padel = run(1, "match", 90, { sport: "racket", title: "Padel", fixed: true, intensity: "high" });

// Mon easy · Tue padel · Wed off · Thu intervals · Fri easy · Sat off · Sun long.
const good = [
  run(0, "easy", 45),
  padel,
  run(3, "intervals", 50, {
    spec: { sport: "running", kind: "intervals", min: 50, work: { reps: 4, min: 3, zone: "I", recMin: 2 } },
  }),
  run(4, "easy", 40),
  run(6, "long", 70),
];

describe("validateWeek", () => {
  it("accepts a balanced week", () => {
    expect(validateWeek(good, ctx())).toEqual({ errors: [], warnings: [] });
  });

  it("rejects sessions on unavailable days and a missing fixed commitment", () => {
    const { errors } = validateWeek([...good.filter((w) => w !== padel), run(2, "easy", 30)], ctx());
    expect(errors).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^Wed is not available/),
        expect.stringMatching(/"Padel" on Tue .* missing/),
      ]),
    );
  });

  it("rejects hard runs on consecutive days, a long run grown too fast and no rest day", () => {
    const week2 = [
      run(0, "tempo", 40),
      run(1, "intervals", 40),
      padel,
      run(2, "easy", 35),
      run(3, "easy", 45),
      run(4, "easy", 45),
      run(5, "easy", 31),
      run(6, "long", 90),
    ];
    const { errors } = validateWeek(
      week2,
      ctx({
        inputs: { ...inputs, availability: [60, 150, 60, 90, 60, 150, 180] },
        week: { ...week, targets: { ...week.targets, goalMin: 320, totalMin: 600 } },
      }),
    );
    expect(errors).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/Mon "tempo run" and Tue "intervals run" are hard runs/),
        expect.stringMatching(/20 min longer than last week/),
        expect.stringMatching(/no rest day/),
      ]),
    );
  });

  it("checks the volume, the long run's share and the sports in the plan", () => {
    const { errors } = validateWeek(
      [padel, run(3, "easy", 30), run(6, "long", 80), run(4, "ride", 60, { sport: "cycling", intensity: "low" })],
      ctx({ previousLongMin: 80 }),
    );
    expect(errors).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/Running adds up to 110 min/),
        expect.stringMatching(/73% of the week/),
        expect.stringMatching(/Cycling, which is not part/),
      ]),
    );
  });

  it("enforces the taper before an A race and warns about padel close to it", () => {
    const raceWeek = { ...week, raceWeek: true, weekStart: "2027-05-10" };
    const tapered = [
      run(0, "easy", 40),
      padel,
      run(3, "intervals", 50, {
        spec: { sport: "running", kind: "intervals", min: 50, work: { reps: 6, min: 4, zone: "I", recMin: 2 } },
      }),
      run(5, "easy", 30, { intensity: "high", title: "sharpener" }),
    ];
    const { errors, warnings } = validateWeek(
      tapered,
      ctx({ week: raceWeek, race: { date: "2027-05-16", priority: "A" } }),
    );
    expect(errors).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/24 min of hard work 3 days before/),
        expect.stringMatching(/"sharpener" is hard the day before/),
      ]),
    );
    expect(warnings.filter((w) => w.includes("Padel"))).toEqual([]); // padel on Tuesday is 5 days out
  });

  it("flags steps that do not add up to the planned duration", () => {
    const off = run(0, "easy", 40, { steps: [{ kind: "work", duration: { type: "time", seconds: 1200 } }] });
    expect(validateWeek([off, ...good.slice(1)], ctx()).errors).toEqual([
      expect.stringMatching(/add up to 20 min, not 40/),
    ]);
  });
});

describe("recovering from an injury", () => {
  it("allows no run over the cap, but leaves other sports and fixed sessions alone", () => {
    const errors = validateWeek(good, ctx({ injuryRunCapMin: 60 })).errors;
    expect(errors.filter((e) => e.includes("injury"))).toEqual([expect.stringContaining("is 70 min")]);
    expect(validateWeek(good, ctx({ injuryRunCapMin: 75 })).errors.filter((e) => e.includes("injury"))).toEqual([]);
    expect(validateWeek(good, ctx()).errors.filter((e) => e.includes("injury"))).toEqual([]);
  });
});

describe("the training model's limits", () => {
  it("lets a vertical week have a longer long run and a bigger jump than a classic one", () => {
    const long = (min: number) => [run(0, "easy", 40), padel, run(3, "easy", 40), run(6, "long", min)];
    const classic = validateWeek(long(90), ctx({ previousLongMin: 70 })).errors;
    const vertical = validateWeek(long(90), ctx({ previousLongMin: 70, params: resolveParams("vertical") })).errors;
    expect(classic.join(" ")).toMatch(/at most \+15/);
    expect(vertical.join(" ")).not.toMatch(/longer than last week/);
  });

  it("warns about hard time against the model's easy share", () => {
    const week = [run(0, "easy", 60), run(3, "tempo", 15, { intensity: "moderate" })];
    const warn = (params?: ReturnType<typeof resolveParams>) =>
      validateWeek(week, ctx({ params })).warnings.some((w) => w.includes("endurance time"));
    expect(warn()).toBe(false); // 20% hard is within the classic 20%
    expect(warn(resolveParams("return"))).toBe(true); // return to running allows 5%
  });
});
