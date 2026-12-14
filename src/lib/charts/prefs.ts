import { z } from "zod";
import { METRIC_KEYS } from "@/lib/metrics/stream-metrics";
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
