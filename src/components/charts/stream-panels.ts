import type { ChartPalette } from "@/lib/chart-theme";
import { minorSplitNumber } from "@/lib/metrics/axis";
import { paceMinorSpeeds, paceSpeedAxis, paceToSpeed, speedToPace } from "@/lib/metrics/pace-axis";
import { type Metric, type MetricKey, robustRange, type Series } from "@/lib/metrics/stream-metrics";
import { touchOptions } from "./chart-touch";
import { axisStyle, baseOption, tooltipBase, type EChartsOption } from "./echart";
import { hrVisualMap, type ZonePiece, withZoneColors } from "./zone-pieces";

export const ZOOM_BAND = 56;
// The id of the wheel and pinch zoom on the activity page. The profile chart above the splits uses the same one, so
// the two charts follow each other's zoom once they are connected.
export const ACTIVITY_ZOOM_ID = "activity-zoom";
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
    { type: "inside", id: ACTIVITY_ZOOM_ID, xAxisIndex, filterMode: "none", ...touchOpts?.dataZoomInside },
    {
      type: "slider",
      xAxisIndex,
      filterMode: "none",
      height: 20,
      bottom: 12,
      borderColor: palette.grid,
      // 0x1f is an alpha of 12%.
      fillerColor: `${palette.muted}1f`,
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
  paceAsSpeed = false,
  hrPieces,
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
  // Plot pace as speed on an axis that is not inverted, with the ticks written as round min/km. Pages that have
  // not moved to it keep pace in seconds per kilometre.
  paceAsSpeed?: boolean;
  // The heart rate zones as visualMap pieces: the heart rate line is colored by zone. Without them it keeps its color.
  hrPieces?: ZonePiece[] | null;
}): EChartsOption {
  const panels = orderPanels(allPanels, visible);
  // The speed axis of each pace panel, when pace is drawn as speed.
  const speedAxes = panels.map(({ metric, series }) =>
    paceAsSpeed && metric.key === "pace"
      ? paceSpeedAxis(
          series.flatMap((s) => s.values),
          panelHeight - PANEL_GAP,
        )
      : undefined,
  );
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
      const speed = speedAxes[i];
      if (speed) {
        return {
          type: "value",
          gridIndex: i,
          min: speed.min,
          max: speed.max,
          name: metric.label,
          nameLocation: "end",
          nameGap: 8,
          nameTextStyle: { color: palette.textSecondary, fontSize: 12, align: "left", padding: [0, 0, 0, -48] },
          ...axis,
          axisLine: { show: false },
          // The round paces are not evenly spaced in speed, so the grid lines are drawn at them on the series.
          splitLine: { show: false },
          axisLabel: {
            ...axis.axisLabel,
            customValues: speed.ticks,
            formatter: (v: number) => (metric.axisFormat ?? String)(speedToPace(v)),
          },
        };
      }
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
    visualMap: hrVisualMap(panels, hrPieces),
    series: withZoneColors(
      panels.flatMap(({ metric, series }, i) =>
        series.map((s, k) => ({
          type: "line",
          name: s.name,
          xAxisIndex: i,
          yAxisIndex: i,
          data: s.xs.map((x, j) => [x, speedAxes[i] ? toSpeed(s.values[j]) : s.values[j]]),
          ...(k === 0 && speedAxes[i] && { markLine: paceGridLines(speedAxes[i], panelHeight - PANEL_GAP, palette) }),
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
      panels,
      hrPieces,
    ),
  };
}

// A pace as the speed it is plotted at; a gap in the stream stays a gap.
const toSpeed = (pace: number | null) => (pace === null ? null : paceToSpeed(pace));

// Grid lines of a speed axis for pace: one at each round min/km tick and thin ones every 10 s between them. They are
// lines of the series because an axis draws its split lines at evenly spaced values only.
function paceGridLines(axis: NonNullable<ReturnType<typeof paceSpeedAxis>>, plotHeight: number, palette: ChartPalette) {
  // Thin lines every 10 s only between evenly spaced ticks.
  const minor = axis.interval ? paceMinorSpeeds(axis.fastest, axis.slowest, axis.interval, plotHeight) : [];
  const line = (yAxis: number, opacity: number) => ({
    yAxis,
    lineStyle: { color: palette.grid, width: 1, type: "solid" as const, opacity },
  });
  return {
    silent: true,
    symbol: "none",
    animation: false,
    label: { show: false },
    data: [...axis.ticks.map((v) => line(v, 1)), ...minor.map((v) => line(v, 0.5))],
  };
}

// Tooltip row: a short line key in the series color, the label in secondary ink, the value bold.
export function tooltipRow(color: string, label: string, value: string, palette: ChartPalette) {
  return `<div style="display:flex;align-items:center;gap:12px;justify-content:space-between">
    <span style="display:flex;align-items:center;gap:6px;color:${palette.textSecondary}">
      <span style="width:12px;height:2px;background:${color};display:inline-block"></span>${label}
    </span><b>${value}</b></div>`;
}
