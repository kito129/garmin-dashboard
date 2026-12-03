import { describe, expect, it } from "vitest";
import type { RawRun } from "../contract/analysis";
import { dropShort, filterRuns, inRange, isEasyRun, withDerived } from "./runs";

const run = (id: number, typeKey: string) => ({ id, typeKey }) as RawRun;
const rows = [run(1, "running"), run(2, "trail_running"), run(3, "treadmill_running")];

describe("filterRuns", () => {
  it("all keeps every run", () => {
    expect(filterRuns(rows, "all").map((r) => r.id)).toEqual([1, 2, 3]);
  });

  it("trail keeps only trail_running", () => {
    expect(filterRuns(rows, "trail").map((r) => r.id)).toEqual([2]);
  });

  it("road keeps every other run", () => {
    expect(filterRuns(rows, "road").map((r) => r.id)).toEqual([1, 3]);
  });
});

describe("inRange", () => {
  const at = (startLocal: string) => ({ startLocal }) as RawRun;

  it("keeps both bounds: the first instant of `from` and the last second of `to`", () => {
    const dated = [
      at("2025-12-31 23:59:59"),
      at("2026-01-01 00:00:00"),
      at("2026-01-31 23:59:59"),
      at("2026-02-01 00:00:00"),
    ];
    expect(inRange(dated, "2026-01-01", "2026-01-31").map((r) => r.startLocal)).toEqual([
      "2026-01-01 00:00:00",
      "2026-01-31 23:59:59",
    ]);
  });
});

describe("dropShort", () => {
  const long = (id: number, distanceM: number | null) => ({ id, distanceM }) as RawRun;

  it("drops runs under 2 km and keeps 2.0 km and a run without a distance", () => {
    const rows = [long(1, 1060), long(2, 2000), long(3, null), long(4, 10000)];
    expect(dropShort(rows).map((r) => r.id)).toEqual([2, 3, 4]);
  });
});

describe("withDerived", () => {
  const base = (o: Partial<RawRun>) => ({ startLocal: "2026-01-01 08:00:00", ...o }) as RawRun;

  it("turns speeds into pace, and speed 0 into null", () => {
    const [a, b] = withDerived([base({ avgSpeedMps: 4, maxSpeedMps: 5, gapMps: 4 }), base({ avgSpeedMps: 0 })]);
    expect(a.paceS).toBe(250);
    expect(a.bestPaceS).toBe(200);
    expect(a.gapS).toBe(250);
    expect(b.paceS).toBeNull();
    expect(b.gapS).toBeNull();
  });

  it("computes the efficiency factor from GAP (or speed) per heartbeat, only from 20 minutes", () => {
    const [a, b, c, d] = withDerived([
      base({ avgSpeedMps: 3, avgHr: 150, movingS: 1500 }),
      base({ avgSpeedMps: 3, avgHr: 150, movingS: 1199 }),
      base({ avgSpeedMps: 3, avgHr: null, movingS: 1500 }),
      base({ avgSpeedMps: 3, gapMps: 3.3, avgHr: 150, movingS: 1500 }),
    ]);
    expect(a.ef).toBeCloseTo(1.2);
    expect(b.ef).toBeNull();
    expect(c.ef).toBeNull();
    expect(d.ef).toBeCloseTo(1.32);
  });

  it("gives the epoch day and the days since the previous run", () => {
    const rows = withDerived([
      base({ startLocal: "2026-01-01 08:00:00" }),
      base({ startLocal: "2026-01-04 18:00:00" }),
      base({ startLocal: "2026-01-04 19:00:00" }),
    ]);
    expect(rows.map((r) => r.restDays)).toEqual([null, 3, 0]);
    expect(rows[0].day).toBe(20454);
  });
});

describe("isEasyRun", () => {
  it("is a run Garmin labels recovery or aerobic base", () => {
    const labelled = (teLabel: string | null) => ({ teLabel }) as RawRun;
    expect(isEasyRun(labelled("RECOVERY"))).toBe(true);
    expect(isEasyRun(labelled("AEROBIC_BASE"))).toBe(true);
    expect(isEasyRun(labelled("TEMPO"))).toBe(false);
    expect(isEasyRun(labelled(null))).toBe(false);
  });
});
