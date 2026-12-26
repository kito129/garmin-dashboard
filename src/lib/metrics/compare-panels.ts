import { type Panel, orderPanels } from "@/components/charts/stream-panels";
import type { CompareItem } from "@/lib/contract/activities";
import { nearestIndex } from "./series";
import type { Sport } from "./sport";
import { type MetricKey, type XMode, metricsFor, xAxisFor } from "./stream-metrics";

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

// What the tooltip lists for one panel at x: one entry per series, its value at the last sample at or
// before x, in the units it is stored in (pace in seconds per km, not the speed it is plotted at). A series that
// starts after x or ends before it, or has no value there, gives null.
export function panelReadout(panel: Panel, x: number): { name: string; color: string; value: number | null }[] {
  return panel.series.map(({ name, color, xs, values }) => ({
    name,
    color,
    value: xs.length && x >= xs[0] && x <= xs[xs.length - 1] ? (values[nearestIndex(xs, x)] ?? null) : null,
  }));
}
