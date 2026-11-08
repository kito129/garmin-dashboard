import { describe, expect, it } from "vitest";
import { type EffortRun, effortSeries, personalBests } from "./best-efforts";

const run = (
  id: number,
  startLocal: string,
  times: Partial<Record<"best1k" | "best5k" | "best10k" | "bestHalf", number | null>> = {},
): EffortRun => ({
  id,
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
    const [k1] = personalBests([
      run(1, "2026-01-01 07:00:00", { best1k: 0 }),
      run(2, "2026-01-02 07:00:00", { best1k: null }),
    ]);
    expect(k1.best).toBeNull();
  });

  it("keeps the first run of the list on an exact tie", () => {
    const [k1] = personalBests([
      run(2, "2026-06-01 07:00:00", { best1k: 230 }),
      run(1, "2026-03-01 07:00:00", { best1k: 230 }),
    ]);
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

describe("effortSeries", () => {
  // 5 km times, newest first like the API.
  const runs = [
    run(4, "2026-07-01 07:00:00", { best5k: 1520 }),
    run(3, "2026-05-01 07:00:00", { best5k: 1480 }),
    run(2, "2026-03-01 07:00:00", { best5k: 1560 }),
    run(1, "2026-01-10 07:00:00", { best5k: 1500 }),
  ];
  const window = { from: "2026-04-01", to: "2026-10-26" };

  it("plots only the runs inside the window, oldest first", () => {
    const { dots, best } = effortSeries(runs, "best5k", window);
    expect(dots.map((d) => d.id)).toEqual([3, 4]);
    expect(best?.id).toBe(3);
  });

  it("draws the record over the whole history, carrying the earlier best into the window", () => {
    const { carryIn, record } = effortSeries(runs, "best5k", window);
    expect(carryIn).toBe(1500);
    expect(record).toEqual([
      { at: "2026-04-01 00:00:00", seconds: 1500 },
      { at: "2026-05-01 07:00:00", seconds: 1480 },
      { at: "2026-10-26 23:59:59", seconds: 1480 },
    ]);
  });

  it("starts the record at the first run when nothing came before the window", () => {
    const { carryIn, record } = effortSeries(runs, "best5k", { from: "2026-01-01", to: "2026-10-26" });
    expect(carryIn).toBeNull();
    expect(record.map((p) => p.seconds)).toEqual([1500, 1480, 1480]);
    expect(record[0].at).toBe("2026-01-10 07:00:00");
  });

  it("fits the axis to the dots in view", () => {
    expect(effortSeries(runs, "best5k", window).axis).toEqual({ min: 1470, max: 1530, interval: 15 });
  });

  it("keeps the fastest dot on the axis however many dots there are", () => {
    const many = Array.from({ length: 60 }, (_, i) =>
      run(i + 1, `2026-06-${String((i % 28) + 1).padStart(2, "0")} 07:00:00`, { best5k: 1500 + i * 5 }),
    );
    many.push(run(99, "2026-06-15 08:00:00", { best5k: 1100 }));
    const { axis } = effortSeries(many, "best5k", window);
    expect(axis!.min).toBeLessThanOrEqual(1100);
  });

  it("pulls a record from before the window onto the axis when it is faster than every dot", () => {
    const { record, axis, carryIn } = effortSeries(
      [run(2, "2026-06-01 07:00:00", { best5k: 1500 }), run(1, "2026-01-10 07:00:00", { best5k: 1400 })],
      "best5k",
      window,
    );
    expect(carryIn).toBe(1400);
    expect(record[0].seconds).toBe(axis!.min);
  });

  it("pulls a slower record onto the axis too", () => {
    const { record, axis } = effortSeries(
      [run(2, "2026-06-01 07:00:00", { best5k: 1500 }), run(1, "2026-01-10 07:00:00", { best5k: 1600 })],
      "best5k",
      window,
    );
    expect(record[0].seconds).toBe(axis!.max);
    expect(record[1].seconds).toBe(1500);
  });

  it("keeps the line flat when a run in the window does not beat the record", () => {
    const { record, axis } = effortSeries(
      [run(2, "2026-06-01 07:00:00", { best5k: 1550 }), run(1, "2026-01-10 07:00:00", { best5k: 1500 })],
      "best5k",
      window,
    );
    // No new record: one level for the whole window, here the edge of the axis since 1500 is off it.
    expect(record.map((p) => p.seconds)).toEqual([axis!.min, axis!.min]);
  });

  it("reports the earlier best when no run falls in the window", () => {
    const series = effortSeries(runs, "best5k", { from: "2026-09-01", to: "2026-10-26" });
    expect(series.dots).toEqual([]);
    expect(series.best).toBeNull();
    expect(series.axis).toBeNull();
    expect(series.carryIn).toBe(1480);
    expect(series.record.map((p) => p.seconds)).toEqual([1480, 1480]);
  });

  it("is empty without any run", () => {
    expect(effortSeries([], "best5k", window)).toEqual({ dots: [], best: null, carryIn: null, record: [], axis: null });
  });

  it("includes runs on the first and last day of the window", () => {
    const edge = [run(2, "2026-10-26 18:00:00", { best5k: 1490 }), run(1, "2026-04-01 06:00:00", { best5k: 1510 })];
    expect(effortSeries(edge, "best5k", window).dots.map((d) => d.id)).toEqual([1, 2]);
  });

  it("ignores runs without a time for that distance and leaves the input alone", () => {
    const input = [run(2, "2026-06-01 07:00:00", { best1k: 240 }), run(1, "2026-05-01 07:00:00", { best5k: 1500 })];
    const copy = structuredClone(input);
    expect(effortSeries(input, "best5k", window).dots.map((d) => d.id)).toEqual([1]);
    expect(input).toEqual(copy);
  });

  it("gives the best to the first run in the caller's order on a tie", () => {
    const tie = [run(2, "2026-06-01 07:00:00", { best5k: 1490 }), run(1, "2026-05-01 07:00:00", { best5k: 1490 })];
    expect(effortSeries(tie, "best5k", window).best?.id).toBe(2);
  });
});
