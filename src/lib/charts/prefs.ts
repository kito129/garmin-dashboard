import { z } from "zod";
import { METRIC_KEYS, type MetricKey } from "@/lib/metrics/stream-metrics";
import { SPORTS } from "@/lib/metrics/sport";

// How many metrics one overlay plot can carry: one y-axis each, and more than three stops being readable.
export const MAX_OVERLAY_METRICS = 3;

export const CHART_VIEWS = ["stacked", "overlay"] as const;
export const CHART_HEIGHTS = ["compact", "normal", "tall"] as const;

const metricList = z
  .array(z.enum(METRIC_KEYS))
  .refine((keys) => new Set(keys).size === keys.length, { error: "A metric is listed twice" });

// What one sport's charts remember: the view, which metrics are visible (in display order), which up to three
// share the overlay plot, and how tall a panel is.
export const sportChartPrefs = z.object({
  view: z.enum(CHART_VIEWS),
  visible: metricList,
  overlay: metricList.max(MAX_OVERLAY_METRICS, { error: `An overlay holds at most ${MAX_OVERLAY_METRICS} metrics` }),
  height: z.enum(CHART_HEIGHTS),
});

// The value of the `charts.prefs` setting: one entry per sport that has saved choices.
export const chartPrefsSchema = z.partialRecord(z.enum(SPORTS), sportChartPrefs);

export type SportChartPrefs = z.infer<typeof sportChartPrefs>;
export type ChartPrefs = z.infer<typeof chartPrefsSchema>;

/**
 * The choices to draw one activity's charts with. With nothing saved, every recorded metric is visible in the
 * standard order. With saved choices, a metric the activity did not record is skipped and a recorded metric the
 * athlete did not list stays hidden, so a newly recorded metric never shows up on its own.
 */
export function resolvePrefs(saved: SportChartPrefs | undefined, recorded: MetricKey[]): SportChartPrefs {
  if (!saved) return { view: "stacked", visible: recorded, overlay: [], height: "normal" };
  const has = new Set(recorded);
  return {
    ...saved,
    visible: saved.visible.filter((key) => has.has(key)),
    overlay: saved.overlay.filter((key) => has.has(key)),
  };
}

// The saved value, or no choices when nothing is saved or the stored value no longer fits the schema.
export function prefsFromSetting(value: unknown): ChartPrefs {
  const parsed = chartPrefsSchema.safeParse(value);
  return parsed.success ? parsed.data : {};
}

// A checkbox in the metrics menu: hides a visible metric, or shows a hidden one at the end. The last visible
// metric stays, so the chart never ends up with nothing to draw.
export function toggleMetric(visible: MetricKey[], key: MetricKey): MetricKey[] {
  if (!visible.includes(key)) return [...visible, key];
  if (visible.length === 1) return [...visible];
  return visible.filter((k) => k !== key);
}

// The up and down buttons: swaps a visible metric with its neighbour. At either end, or for a metric that is not
// visible, the order stays as it is.
export function moveMetric(visible: MetricKey[], key: MetricKey, direction: "up" | "down"): MetricKey[] {
  const from = visible.indexOf(key);
  const to = direction === "up" ? from - 1 : from + 1;
  const next = [...visible];
  if (from < 0 || to < 0 || to >= next.length) return next;
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

// The rows of the menu: the visible metrics in their display order, then the recorded ones that are hidden, in
// the standard order. A visible metric this activity did not record has no row.
export function metricRows(visible: MetricKey[], recorded: MetricKey[]): { key: MetricKey; visible: boolean }[] {
  const has = new Set(recorded);
  const shown = visible.filter((key) => has.has(key));
  const hidden = recorded.filter((key) => !visible.includes(key));
  return [...shown.map((key) => ({ key, visible: true })), ...hidden.map((key) => ({ key, visible: false }))];
}

/**
 * What to store for a sport when the athlete changes the charts of one activity. The menu works on the metrics this
 * activity recorded, so `next.visible` lacks the others. Merge it into the saved list (the standard one when nothing
 * is saved): a metric this activity did not record keeps its place, the recorded slots take the new order (a slot
 * with no key left is a hidden metric), and a newly shown metric goes at the end. The overlay and the view stay as
 * saved, since this menu does not change them.
 */
export function prefsToSave(
  saved: SportChartPrefs | undefined,
  next: SportChartPrefs,
  recorded: MetricKey[],
  standard: MetricKey[],
): SportChartPrefs {
  const has = new Set(recorded);
  const queue = [...next.visible];
  const visible: MetricKey[] = [];
  for (const key of saved?.visible ?? standard) {
    if (!has.has(key)) visible.push(key);
    else {
      const placed = queue.shift();
      if (placed) visible.push(placed);
    }
  }
  visible.push(...queue);
  return { view: saved?.view ?? next.view, visible, overlay: saved?.overlay ?? next.overlay, height: next.height };
}
