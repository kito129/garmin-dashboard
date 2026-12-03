import { describe, expect, it } from "vitest";
import type { RawRun } from "../contract/analysis";
import { withDerived } from "./runs";
import { scatterData } from "./scatter";

const run = (id: number, startLocal: string, o: Partial<RawRun>) =>
  ({ id, name: `Run ${id}`, startLocal, ...o }) as RawRun;
const rows = withDerived([
  run(1, "2026-01-01 08:00:00", { avgHr: 150, maxHr: 180, distanceM: 5000 }),
  run(2, "2026-01-03 08:00:00", { avgHr: 160, maxHr: null, distanceM: 10000 }),
]);

describe("scatterData", () => {
  it("skips a run per series when it lacks x or y", () => {
    const data = scatterData(rows, "distanceM", ["avgHr", "maxHr"]);
    expect(data.x).toBe("distanceM");
    const [avg, max] = data.series;
    expect(avg.points).toEqual([
      [5000, 150, 1],
      [10000, 160, 2],
    ]);
    expect(avg.fit?.slope).toBeCloseTo(0.002);
    expect(max.points).toEqual([[5000, 180, 1]]);
    expect(max.fit).toBeNull();
  });

  it("names the runs that have a point", () => {
    const data = scatterData(rows, "distanceM", ["maxHr"]);
    expect(data.runs).toEqual({ 1: { date: "2026-01-01", name: "Run 1" } });
  });

  it("adds a 10-point trailing trend only over time", () => {
    const byDay = scatterData(rows, "day", ["avgHr"]).series[0];
    expect(byDay.trend).toEqual([
      [rows[0].day, 150],
      [rows[1].day, 155],
    ]);
    expect(scatterData(rows, "distanceM", ["avgHr"]).series[0].trend).toBeNull();
  });
});
