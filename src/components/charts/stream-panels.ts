import type { ChartPalette } from "@/lib/chart-theme";
import { minorSplitNumber } from "@/lib/metrics/axis";
import { type Metric, type MetricKey, robustRange, type Series } from "@/lib/metrics/stream-metrics";
import { touchOptions } from "./chart-touch";
import { axisStyle, baseOption, tooltipBase, type EChartsOption } from "./echart";

export const ZOOM_BAND = 56;
// The part of a panel that is not plot: its title above and the axis labels below.
export const PANEL_GAP = 36;

export type PanelSeries = { name: string; color: string; xs: number[]; values: Series };
export type Panel = { metric: Metric; series: PanelSeries[] };

// The panels the owner chose, in the order they chose. No list means every panel as it came; a key
// that no panel has (a metric this sport lacks) is skipped.
export function orderPanels(panels: Panel[], visible?: MetricKey[]): Panel[] {
  if (!visible) return panels;
  return visible.flatMap((key) => panels.find((p) => p.metric.key === key) ?? []);
}

// The crosshair is one line across every x axis, so both views move it together.
export function linkedAxisPointer(palette: ChartPalette) {
  return { link: [{ xAxisIndex: "all" as const }], lineStyle: { color: palette.muted, width: 1 } };
}

// Wheel and pinch zoom plus the slider under the chart, over the given x axes. Both views share it.
export function zoomOptions({
  xAxisIndex,
  palette,
  formatX,
  touchOpts,
}: {
  xAxisIndex: number[];
  palette: ChartPalette;
  formatX: (v: number) => string;
  touchOpts?: ReturnType<typeof touchOptions>;
}) {
  return [
    { type: "inside", xAxisIndex, filterMode: "none", ...touchOpts?.dataZoomInside },
    {
      type: "slider",
      xAxisIndex,
      filterMode: "none",
      height: 20,
      bottom: 12,
      borderColor: palette.grid,
      fillerColor: "rgba(128,128,128,0.12)",
      dataBackground: { lineStyle: { color: palette.axis }, areaStyle: { color: palette.grid } },
      labelFormatter: (value: number) => formatX(value),
      textStyle: { color: palette.muted },
    },
  ];
}

// Stacked panels, one metric each, sharing one x axis, crosshair and zoom. Stacked panels are the
// default view: each panel has a single y-scale. Putting several metrics on one plot with their
// own y axes is a separate overlay view, only to show how metrics relate. Several series in a
// panel are the same metric for different activities.
export function stackedOption({
  panels: allPanels,
  visible,
  palette,
  formatX,
  tooltip,
  panelHeight,
  touch = false,
}: {
  panels: Panel[];
  // The metrics to draw, in order. Leave it out to draw every panel.
  visible?: MetricKey[];
  palette: ChartPalette;
  formatX: (v: number) => string;
  tooltip: (params: unknown) => string;
  // Height of one panel; PANEL_GAP of it is the title and axis gap, the rest is the plot.
  panelHeight: number;
  // A touch screen scrubs with one finger and keeps the tooltip after the finger lifts. Leave it off for a mouse.
  touch?: boolean;
}): EChartsOption {
  const panels = orderPanels(allPanels, visible);
  const axis = axisStyle(palette);
  const touchOpts = touch ? touchOptions() : undefined;
  const xMax = Math.max(0, ...panels.flatMap((panel) => panel.series.map((s) => s.xs.at(-1) ?? 0)));
  const allX = panels.map((_, i) => i);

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
    grid: panels.map((_, i) => ({ left: 56, right: 16, top: 24 + i * panelHeight, height: panelHeight - PANEL_GAP })),
    xAxis: panels.map((_, i) => ({
      type: "value",
      gridIndex: i,
      min: 0,
      max: xMax,
      ...axis,
      splitLine: { show: false },
      axisLabel: { ...axis.axisLabel, show: i === panels.length - 1, formatter: formatX },
    })),
    yAxis: panels.map(({ metric, series }, i) => {
      const range = metric.area
        ? undefined
        : robustRange(
            series.flatMap((s) => s.values),
            metric.key === "pace",
          );
      const minor = range && minorSplitNumber(metric.key, range, panelHeight - PANEL_GAP);
      return {
        type: "value",
        gridIndex: i,
        scale: true,
        ...range,
        // Thin lines between the major ones: every 5 bpm on heart rate, every 10 s on pace.
        ...(minor && {
          minorTick: { show: true, splitNumber: minor, length: 0 },
          minorSplitLine: { show: true, lineStyle: { color: palette.grid, width: 1, opacity: 0.5 } },
        }),
        inverse: metric.inverse,
        name: metric.label,
        // On an inverted axis "end" is the bottom; the label always sits above the panel.
        nameLocation: metric.inverse ? "start" : "end",
        nameGap: 8,
        nameTextStyle: { color: palette.textSecondary, fontSize: 12, align: "left", padding: [0, 0, 0, -48] },
        ...axis,
        axisLine: { show: false },
        axisLabel: { ...axis.axisLabel, formatter: metric.axisFormat ?? ((v: number) => String(Math.round(v))) },
      };
    }),
    dataZoom: zoomOptions({ xAxisIndex: allX, palette, formatX, touchOpts }),
    series: panels.flatMap(({ metric, series }, i) =>
      series.map((s) => ({
        type: "line",
        name: s.name,
        xAxisIndex: i,
        yAxisIndex: i,
        data: s.xs.map((x, j) => [x, s.values[j]]),
        showSymbol: false,
        connectNulls: false,
        clip: true,
        sampling: "lttb",
        lineStyle: { width: 2, color: s.color, cap: "round", join: "round" },
        itemStyle: { color: s.color },
        areaStyle: metric.area && series.length === 1 ? { color: s.color, opacity: 0.1 } : undefined,
        emphasis: { disabled: true },
      })),
    ),
  };
}

// Tooltip row: a short line key in the series color, the label in secondary ink, the value bold.
export function tooltipRow(color: string, label: string, value: string, palette: ChartPalette) {
  return `<div style="display:flex;align-items:center;gap:12px;justify-content:space-between">
    <span style="display:flex;align-items:center;gap:6px;color:${palette.textSecondary}">
      <span style="width:12px;height:2px;background:${color};display:inline-block"></span>${label}
    </span><b>${value}</b></div>`;
}
