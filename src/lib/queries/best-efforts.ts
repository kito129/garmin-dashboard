import type { BestEffortsData, BestEffortsParams } from "../contract/training";
import { getDb, type Db } from "../db";
import { EFFORTS, effortSeries, personalBests } from "../metrics/best-efforts";
import { rangeStart } from "../metrics/range";
import { listActivities } from "./activities";

// Runs come newest first, which the tie rule of personalBests and effortSeries relies on. Without `from`
// the window starts at the earliest run (a year back when there is none).
export function bestEfforts(params: BestEffortsParams, db: Db = getDb()): BestEffortsData {
  const runs = listActivities(db).filter((a) => a.sport === "running");
  const window = { from: params.from ?? rangeStart("all", runs, params.to), to: params.to };
  return {
    window,
    rows: EFFORTS.map((effort) => ({ effort, series: effortSeries(runs, effort.key, window) })).filter(
      ({ series }) => series.dots.length > 0 || series.carryIn !== null,
    ),
    // Over every run, whatever the window.
    bests: personalBests(runs).map(({ key, label, meters, seconds, best }) => ({
      key,
      label,
      meters,
      seconds,
      best: best && { id: best.id, startLocal: best.startLocal },
    })),
  };
}
