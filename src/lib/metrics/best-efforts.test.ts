import { describe, expect, it } from "vitest";
import { type EffortRun, personalBests } from "./best-efforts";

const run = (id: number, startLocal: string, times: Partial<Record<"best1k" | "best5k" | "best10k" | "bestHalf", number | null>> = {}): EffortRun => ({
  id,
  name: `Run ${id}`,
  startLocal,
  best1k: null,
  best5k: null,
  best10k: null,
  bestHalf: null,
  ...times,
});

describe("personalBests", () => {
  const runs = [
    run(3, "2026-09-01 07:00:00", { best1k: 250, best5k: 1500 }),
    run(2, "2026-06-01 07:00:00", { best1k: 230, best5k: 1560, best10k: 3300 }),
    run(1, "2026-03-01 07:00:00", { best1k: 260 }),
  ];

  it("picks the fastest run for each distance", () => {
    const [k1, k5, k10] = personalBests(runs);
    expect([k1.best?.id, k1.seconds]).toEqual([2, 230]);
    expect([k5.best?.id, k5.seconds]).toEqual([3, 1500]);
    expect([k10.best?.id, k10.seconds]).toEqual([2, 3300]);
  });

  it("leaves a distance nobody ran empty", () => {
    const half = personalBests(runs)[3];
    expect(half.best).toBeNull();
    expect(half.seconds).toBeNull();
  });

  it("ignores missing and zero times", () => {
    const [k1] = personalBests([run(1, "2026-01-01 07:00:00", { best1k: 0 }), run(2, "2026-01-02 07:00:00", { best1k: null })]);
    expect(k1.best).toBeNull();
  });

  it("keeps the first run of the list on an exact tie", () => {
    const [k1] = personalBests([run(2, "2026-06-01 07:00:00", { best1k: 230 }), run(1, "2026-03-01 07:00:00", { best1k: 230 })]);
    expect(k1.best?.id).toBe(2);
  });

  it("returns the caller's own run objects, extra fields included", () => {
    const withExtra = [{ ...run(1, "2026-01-01 07:00:00", { best1k: 240 }), distanceM: 5000 }];
    expect(personalBests(withExtra)[0].best?.distanceM).toBe(5000);
  });

  it("names the four distances with their length", () => {
    expect(personalBests([]).map((e) => [e.label, e.meters])).toEqual([
      ["1 km", 1000],
      ["5 km", 5000],
      ["10 km", 10_000],
      ["Half marathon", 21_098],
    ]);
  });
});
