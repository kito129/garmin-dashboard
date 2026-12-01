import type { RawRun, RunFilter } from "../contract/analysis";

// "trail" is typeKey trail_running, "road" every other run.
export function filterRuns(rows: RawRun[], run: RunFilter): RawRun[] {
  if (run === "all") return rows;
  return rows.filter((r) => (r.typeKey === "trail_running") === (run === "trail"));
}
