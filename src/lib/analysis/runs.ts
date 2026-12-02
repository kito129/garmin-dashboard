import { type RawRun, type RunFilter, SHORT_RUN_M } from "../contract/analysis";

// "trail" is typeKey trail_running, "road" every other run.
export function filterRuns(rows: RawRun[], run: RunFilter): RawRun[] {
  if (run === "all") return rows;
  return rows.filter((r) => (r.typeKey === "trail_running") === (run === "trail"));
}

// Runs from the first instant of `from` to the last second of `to`, both days included.
export function inRange(rows: RawRun[], from: string, to: string): RawRun[] {
  return rows.filter((r) => r.startLocal >= from && r.startLocal <= `${to} 23:59:59`);
}

// A run without a distance stays: its length is unknown.
export function dropShort(rows: RawRun[]): RawRun[] {
  return rows.filter((r) => r.distanceM === null || r.distanceM >= SHORT_RUN_M);
}
