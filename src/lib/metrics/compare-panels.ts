import { type Panel, orderPanels } from "@/components/charts/stream-panels";
import type { CompareItem } from "@/lib/contract/activities";
import { speedToPace } from "./pace-axis";
import type { Sport } from "./sport";
import { type Metric, type MetricKey, type XMode, metricsFor, xAxisFor } from "./stream-metrics";

// One panel per metric, one line per compared activity that recorded it. An activity keeps its
// color by its place in the list, even when an earlier one has no streams. No list means every
// recorded metric; a key nothing recorded is skipped.
export function comparePanels(
  items: CompareItem[],
  colors: string[],
  sport: Sport,
  mode: XMode,
  visible?: MetricKey[],
): Panel[] {
  const withStreams = items.map((item, i) => ({ item, color: colors[i] })).filter((x) => x.item.streams);
  const panels = metricsFor(sport).flatMap((metric) => {
    const series = withStreams.flatMap(({ item, color }) => {
      const values = metric.extract(item.streams!);
      return values?.some((v) => v !== null)
        ? [{ name: item.name, color, xs: xAxisFor(item.streams!, sport, mode), values }]
        : [];
    });
    return series.length ? [{ metric, series }] : [];
  });
  return orderPanels(panels, visible);
}

// The value a metric's `format` expects, from the value the chart holds for a point: pace is
// plotted as speed on the speed scale, every other metric is plotted as it is.
export function plottedValue(metric: Metric, plotted: number): number {
  return metric.key === "pace" ? speedToPace(plotted) : plotted;
}
