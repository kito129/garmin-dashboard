import type { ChartPalette } from "@/lib/chart-theme";
import { MAX_OVERLAY_METRICS } from "@/lib/charts/prefs";
import { type AxisRange, niceStep } from "@/lib/metrics/axis";
import { paceToSpeed, speedToPace } from "@/lib/metrics/pace-axis";
import { type MetricKey, percentileRange } from "@/lib/metrics/stream-metrics";
import { touchOptions } from "./chart-touch";
import { axisStyle, baseOption, tooltipBase, type EChartsOption } from "./echart";
import { linkedAxisPointer, orderPanels, PANEL_GAP, type Panel, zoomOptions } from "./stream-panels";
import { hrVisualMap, type ZonePiece, withZoneColors } from "./zone-pieces";

// Every axis has the same number of grid intervals, so the one set of grid lines reads for all of them.
export const OVERLAY_INTERVALS = 4;
// Room each right-hand axis takes: its labels. The left axis has the same room.
const AXIS_WIDTH = 56;
const EDGE = 16;
// Space above the plot for the axis names. The frame's toolbar buttons end near y = 28, so the names of the
// right-hand axes sit below them, the third one a row above the second.
export const OVERLAY_TOP = 68;
const NAME_GAP = 8;
const NAME_ROW = 16;
// The narrowest speed range worth drawing: 0.1 m/s per interval, about 20 s/km at a 5:00 pace.
const SPEED_MIN_SPAN = 0.4;

// A pace as the speed it is plotted at; a gap in the stream stays a gap.
const toSpeed = (pace: number | null) => (pace === null ? null : paceToSpeed(pace));

// Height of the overlay plot for a stacked panel height: the chart is as tall as two stacked panels, so it reads as
// one big panel. The extra room for the names comes out of the plot, not out of the chart.
export function overlayPlotHeight(panelHeight: number): number {
  return 2 * panelHeight - PANEL_GAP - (OVERLAY_TOP - 24);
}

// A range covering lo..hi in exactly `intervals` steps, on a clean step size (the pace steps for pace).
// Axes with different data can share one grid only if each has the same number of steps. `minSpan` is the narrowest
// range worth drawing, in the unit of the axis.
export function alignedRange(lo: number, hi: number, intervals: number, pace = false, minSpan = intervals): AxisRange {
  // A flat or nearly flat series is widened around its middle to `minSpan` (one unit per interval unless the caller
  // knows its unit is smaller), so the line sits away from the edges and the step is at least 1 (no repeated labels
  // like 11, 11, 12).
  if (hi - lo < minSpan) {
    const mid = (lo + hi) / 2;
    lo = mid - minSpan / 2;
    hi = mid + minSpan / 2;
  }
  let interval = niceStep(hi - lo, intervals, pace);
  let min = Math.floor(lo / interval) * interval;
  // Rounding the bottom down can leave the top short: take the next clean step until it fits.
  while (min + intervals * interval < hi) {
    const next = niceStep(interval * intervals * 1.001, intervals, pace);
    // The pace steps run out at 3600; real data never gets there, as a pace slower than 1800 s/km is dropped
    // when the stream is extracted.
    if (next <= interval) break;
    interval = next;
    min = Math.floor(lo / interval) * interval;
  }
  return { min, max: min + intervals * interval, interval };
}

// Up to three metrics on one plot, each with its own y axis in its own color: the first on the left,
// the others on the right. It shows how metrics move together; the stacked panels are for reading values.
export function overlayOption({
  panels: allPanels,
  overlay,
  palette,
  formatX,
  tooltip,
  plotHeight,
  touch = false,
  hrPieces,
}: {
  panels: Panel[];
  // The metrics to draw, in order; at most three are used.
  overlay: MetricKey[];
  palette: ChartPalette;
  formatX: (v: number) => string;
  tooltip: (params: unknown) => string;
  // Height of the plot itself in px, without the title row above and the zoom slider below.
  plotHeight: number;
  // A touch screen scrubs with one finger and keeps the tooltip after the finger lifts. Leave it off for a mouse.
  touch?: boolean;
  // The heart rate zones as visualMap pieces: the heart rate line is colored by zone, its axis keeps the metric color.
  hrPieces?: ZonePiece[] | null;
}): EChartsOption {
  const panels = orderPanels(allPanels, overlay).slice(0, MAX_OVERLAY_METRICS);
  const axis = axisStyle(palette);
  const touchOpts = touch ? touchOptions() : undefined;
  const xMax = Math.max(0, ...panels.flatMap((panel) => panel.series.map((s) => s.xs.at(-1) ?? 0)));
  const rightAxes = Math.max(0, panels.length - 1);

  return {
    ...baseOption(palette),
    axisPointer: linkedAxisPointer(palette),
    tooltip: {
      ...tooltipBase(palette),
      trigger: "axis",
      axisPointer: { type: "line", animation: false },
      formatter: tooltip,
      ...touchOpts?.tooltip,
    },
    grid: { left: AXIS_WIDTH, right: EDGE + AXIS_WIDTH * rightAxes, top: OVERLAY_TOP, height: plotHeight },
    xAxis: {
      type: "value",
      min: 0,
      max: xMax,
      ...axis,
      splitLine: { show: false },
      axisLabel: { ...axis.axisLabel, formatter: formatX, hideOverlap: true },
    },
    yAxis: panels.map(({ metric, series }, i) => {
      const color = metric.color(palette);
      // Pace is drawn as speed, so the faster pace is higher and equal changes take equal space; the labels turn
      // each tick back into min/km. Its ticks are not round paces: round paces are not evenly spaced in speed, and the
      // four equal steps are what let one set of grid lines read for every axis.
      const isPace = metric.key === "pace";
      const span = percentileRange(
        series.flatMap((s) => (isPace ? s.values.map(toSpeed) : s.values)),
        0.02,
        0.98,
      );
      const range = span
        ? alignedRange(span.min, span.max, OVERLAY_INTERVALS, false, isPace ? SPEED_MIN_SPAN : undefined)
        : { min: 0, max: OVERLAY_INTERVALS, interval: 1 };
      const right = i > 0;
      return {
        type: "value",
        position: right ? "right" : "left",
        // The third axis moves out past the second one's labels.
        offset: i === 2 ? AXIS_WIDTH : 0,
        ...range,
        inverse: isPace ? false : metric.inverse,
        name: metric.label,
        // On an inverted axis "end" is the bottom; the name always sits above the plot.
        nameLocation: metric.inverse && !isPace ? "start" : "end",
        // The third name goes a row above the second, so two right-hand names never share a row.
        nameGap: i === 2 ? NAME_GAP + NAME_ROW : NAME_GAP,
        // Left name starts at the plot's left edge, right names end at the right edge of their labels.
        nameTextStyle: right
          ? { color, fontSize: 12, align: "right", padding: [0, -(AXIS_WIDTH - 8), 0, 0] }
          : { color, fontSize: 12, align: "left", padding: [0, 0, 0, -(AXIS_WIDTH - 8)] },
        axisLine: { show: true, lineStyle: { color } },
        axisTick: { show: true, lineStyle: { color } },
        axisLabel: {
          ...axis.axisLabel,
          color,
          formatter: isPace
            ? // A speed of zero or less is no pace.
              (v: number) => (v > 0 ? (metric.axisFormat ?? String)(speedToPace(v)) : "")
            : (metric.axisFormat ?? ((v: number) => String(Math.round(v)))),
        },
        // One set of grid lines is enough; the aligned axes make it read for all of them.
        splitLine: { ...axis.splitLine, show: i === 0 },
      };
    }),
    dataZoom: zoomOptions({ xAxisIndex: [0], palette, formatX, touchOpts }),
    visualMap: hrVisualMap(panels, hrPieces),
    series: withZoneColors(
      panels.flatMap(({ metric, series }, i) =>
        series.map((s) => ({
          type: "line",
          name: s.name,
          xAxisIndex: 0,
          yAxisIndex: i,
          data: s.xs.map((x, j) => [x, metric.key === "pace" ? toSpeed(s.values[j]) : s.values[j]]),
          showSymbol: false,
          connectNulls: false,
          clip: true,
          sampling: "lttb",
          lineStyle: { width: 2, color: s.color, cap: "round", join: "round" },
          itemStyle: { color: s.color },
          emphasis: { disabled: true },
        })),
      ),
      panels,
      hrPieces,
    ),
  };
}
