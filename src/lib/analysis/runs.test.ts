import { describe, expect, it } from "vitest";
import type { RawRun } from "../contract/analysis";
import { filterRuns, inRange } from "./runs";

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
