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

// The value of the `charts.prefs` setting: one entry per sport that has saved choices. zod skips a "__proto__" key
// without an issue, so a save that holds only that key would replace the saved choices with nothing.
export const chartPrefsSchema = z
  .unknown()
  .refine((value) => !(value instanceof Object && Object.hasOwn(value, "__proto__")), { error: "Unknown sport" })
  .pipe(z.partialRecord(z.enum(SPORTS), sportChartPrefs));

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

// A checkbox in the overlay menu: adds a metric at the end, up to the limit, or removes one. The last metric stays,
// so the plot never ends up empty. At the limit a further metric is not added.
export function toggleOverlay(overlay: MetricKey[], key: MetricKey): MetricKey[] {
  if (!overlay.includes(key)) return overlay.length >= MAX_OVERLAY_METRICS ? [...overlay] : [...overlay, key];
  if (overlay.length === 1) return [...overlay];
  return overlay.filter((k) => k !== key);
}

// The overlay to show when none is saved: the first metrics in the visible order, up to the limit.
export function defaultOverlay(visible: MetricKey[]): MetricKey[] {
  return visible.slice(0, MAX_OVERLAY_METRICS);
}

/**
 * What to store for a sport when the athlete changes one choice of one activity's charts. Only the fields the patch
 * names are written, so a save from one view never rewrites what the other view keeps. The base is what is saved, or
 * the defaults with the standard metric list when nothing is.
 *
 * A `visible` patch lists only what this activity recorded, so merge it into the saved list: a metric this activity
 * did not record keeps its place, the recorded slots take the new order (a slot with no key left is a hidden metric),
 * and a newly shown metric goes at the end. An `overlay` patch replaces the saved overlay, since merging a list that
 * is capped at three has no clear meaning.
 */
export function prefsToSave(
  saved: SportChartPrefs | undefined,
  patch: Partial<SportChartPrefs>,
  recorded: MetricKey[],
  standard: MetricKey[],
): SportChartPrefs {
  const base: SportChartPrefs = saved ?? { view: "stacked", visible: standard, overlay: [], height: "normal" };
  let visible = [...base.visible];
  if (patch.visible) {
    const has = new Set(recorded);
    const queue = [...patch.visible];
    visible = [];
    for (const key of base.visible) {
      if (!has.has(key)) visible.push(key);
      else {
        const placed = queue.shift();
        if (placed) visible.push(placed);
      }
    }
    visible.push(...queue);
  }
  return {
    view: patch.view ?? base.view,
    visible,
    overlay: patch.overlay ?? base.overlay,
    height: patch.height ?? base.height,
  };
}
