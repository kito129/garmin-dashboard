import { describe, expect, it } from "vitest";
import type { RawRun } from "../contract/analysis";
import { filterRuns } from "./runs";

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
