import type { RunFieldKey, RunRow, ScatterData, ScatterSeries } from "../contract/analysis";
import { trailingMean } from "../metrics/series";
import { linearFit } from "../metrics/stats";

const TREND_WINDOW = 10;

// One series per y field against x. A run is skipped in a series when it lacks x or y.
export function scatterData(rows: RunRow[], x: RunFieldKey, ys: RunFieldKey[]): ScatterData {
  const runs: ScatterData["runs"] = {};
  const series = ys.map((field): ScatterSeries => {
    const points: ScatterSeries["points"] = [];
    for (const r of rows) {
      const px = r[x];
      const py = r[field];
      if (px === null || py === null) continue;
      points.push([px, py, r.id]);
      runs[r.id] = { date: r.startLocal.slice(0, 10), name: r.name };
    }
    const trendY = trailingMean(
      points.map(([, y]) => y),
      TREND_WINDOW,
    );
    return {
      field,
      points,
      fit: linearFit(points.map(([px, py]) => [px, py])),
      trend: x === "day" ? points.map(([px], i) => [px, trendY[i] as number]) : null,
    };
  });
  return { x, series, runs };
}
