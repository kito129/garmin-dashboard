import { type RawRun, type RunFilter, type RunRow, SHORT_RUN_M } from "../contract/analysis";
import { paceSeconds } from "../metrics/units";

// "trail" is typeKey trail_running, "road" every other run.
export function filterRuns(rows: RawRun[], run: RunFilter): RawRun[] {
  if (run === "all") return rows;
  return rows.filter((r) => (r.typeKey === "trail_running") === (run === "trail"));
}

// Runs from the first instant of `from` to the last second of `to`, both days included.
export function inRange<T extends RawRun>(rows: T[], from: string, to: string): T[] {
  return rows.filter((r) => r.startLocal >= from && r.startLocal <= `${to} 23:59:59`);
}

// A run without a distance stays: its length is unknown.
export function dropShort(rows: RawRun[]): RawRun[] {
  return rows.filter((r) => r.distanceM === null || r.distanceM >= SHORT_RUN_M);
}

// Garmin labels these efforts as easy, so heart rate, pace and efficiency compare like with like.
export const isEasyRun = (r: RawRun) => r.teLabel === "RECOVERY" || r.teLabel === "AEROBIC_BASE";

// Epoch day of the date in "YYYY-MM-DD ..." (UTC arithmetic on the string, no time zones).
const epochDay = (startLocal: string) => Date.parse(`${startLocal.slice(0, 10)}T00:00:00Z`) / 86_400_000;

// Efficiency factor needs a run long enough for the heart rate to settle.
const EF_MIN_S = 1200;

// Adds the derived columns, once. `restDays` is measured against the previous run in `runs`, which is
// expected oldest first (null for the first).
export function withDerived(runs: RawRun[]): RunRow[] {
  let prevDay: number | null = null;
  return runs.map((r) => {
    const day = epochDay(r.startLocal);
    const speed = r.gapMps ?? r.avgSpeedMps;
    const ef = r.avgHr && speed && r.movingS !== null && r.movingS >= EF_MIN_S ? (speed * 60) / r.avgHr : null;
    const restDays = prevDay === null ? null : day - prevDay;
    prevDay = day;
    return {
      ...r,
      day,
      paceS: paceSeconds(r.avgSpeedMps),
      bestPaceS: paceSeconds(r.maxSpeedMps),
      gapS: paceSeconds(r.gapMps),
      ef,
      restDays,
    };
  });
}
