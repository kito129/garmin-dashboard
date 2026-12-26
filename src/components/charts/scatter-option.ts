import type { ChartPalette } from "@/lib/chart-theme";
import { DAY_MS } from "@/lib/dates";
import { RUN_FIELD_META, type RunFieldKey, type ScatterData } from "@/lib/contract/analysis";
import { touchOptions } from "./chart-touch";
import { axisStyle, baseOption, tooltipBase, type EChartsOption } from "./echart";
import { tooltipRow } from "./stream-panels";

// Space above the plot of a two-axis chart for the axis names under the legend: the gap to the axis, and the grid top.
// 56 assumes a legend of at most two rows.
const NAME_GAP = 8;
const NAMED_TOP = 56;
const PLAIN_TOP = 36;

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Heart rate is red and pace blue wherever they appear; any other field takes the series colors.
const kindColor = (field: RunFieldKey, palette: ChartPalette) => {
  const kind = RUN_FIELD_META[field].kind;
  return kind === "hr" ? palette.metric.hr : kind === "pace" ? palette.metric.speed : null;
};

// One color per y field. The second never repeats the first: it takes `series[1]` when both map to the same color.
export function scatterColors(fields: RunFieldKey[], palette: ChartPalette): string[] {
  const first = kindColor(fields[0], palette) ?? palette.series[0];
  if (fields.length < 2) return [first];
  const own = kindColor(fields[1], palette);
  return [first, own && own !== first ? own : palette.series[1]];
}

// Points per y field with a dashed least-squares line across the x extent and, over time, a solid trend line.
// A second field of another kind or unit gets its own axis on the right. `day` is epoch days on the wire and a time
// axis here.
export function scatterOption({
  data,
  colors,
  palette,
  format,
  touch = false,
}: {
  data: ScatterData;
  colors: string[];
  palette: ChartPalette;
  format: (field: RunFieldKey, v: number) => string;
  // A touch screen keeps the tooltip after the finger lifts. Leave it off for a mouse.
  touch?: boolean;
}): EChartsOption {
  const axis = axisStyle(palette);
  const isTime = data.x === "day";
  const toX = (x: number) => (isTime ? x * DAY_MS : x);
  const fields = data.series.map((s) => s.field);
  // Two different unitless fields are different quantities, so they never share an axis.
  const same = (a: RunFieldKey, b: RunFieldKey) => {
    const [ma, mb] = [RUN_FIELD_META[a], RUN_FIELD_META[b]];
    return ma.kind === mb.kind && ma.unit === mb.unit && (a === b || ma.unit !== "");
  };
  const axisOf = fields.map((field) => (same(field, fields[0]) ? 0 : 1));
  const second = axisOf.includes(1);
  // Room for the R² labels, which start at the plot's right edge: a margin on a one-axis chart, and on a two-axis
  // chart a gap between the plot and the right axis labels.
  const r2Room = data.series.some((s) => s.fit) ? 44 : 0;

  // With two axes each is named by its field and colored like its series; one axis stays neutral.
  const yAxis = (field: RunFieldKey, grid: boolean, color?: string) => ({
    type: "value" as const,
    scale: true,
    splitNumber: 4,
    ...axis,
    splitLine: { ...axis.splitLine, show: grid },
    axisLine: { show: false },
    axisLabel: { ...axis.axisLabel, formatter: (v: number) => format(field, v) },
    ...(color && {
      name: RUN_FIELD_META[field].label,
      // The name sits above the plot, on the side of its axis: the left one starts at the axis, the right one ends there.
      nameLocation: "end" as const,
      nameGap: NAME_GAP,
      nameTextStyle: { color, fontSize: 12, align: grid ? ("left" as const) : ("right" as const) },
      axisLine: { show: true, lineStyle: { color } },
      axisTick: { show: true, lineStyle: { color } },
      axisLabel: { ...axis.axisLabel, color, formatter: (v: number) => format(field, v) },
    }),
  });

  // A series on the right axis and one with a fit say so in their name, which the legend shows.
  const r2Text = (r2: number) => `R² ${r2.toFixed(2)}`;
  const pointNames = data.series.map(
    (s, i) =>
      RUN_FIELD_META[s.field].label + (axisOf[i] === 1 ? " (right)" : "") + (s.fit ? ` · ${r2Text(s.fit.r2)}` : ""),
  );

  // The scatter series come first, so a tooltip's `seriesIndex` is the index of its y field.
  const points = data.series.map((s, i) => ({
    type: "scatter",
    name: pointNames[i],
    yAxisIndex: axisOf[i],
    symbolSize: 7,
    itemStyle: { color: colors[i], opacity: 0.7 },
    data: s.points.map(([x, y, id]) => [toX(x), y, id]),
    emphasis: { itemStyle: { opacity: 1 } },
  }));
  const overlays = data.series.flatMap((s, i) => {
    const color = colors[i];
    const name = RUN_FIELD_META[s.field].label;
    const yAxisIndex = axisOf[i];
    const xs = s.points.map(([x]) => x);
    const lineBase = { type: "line", yAxisIndex, silent: true, showSymbol: false, tooltip: { show: false } };
    const out: object[] = [];
    if (s.fit && xs.length > 1) {
      const [lo, hi] = [Math.min(...xs), Math.max(...xs)];
      const { slope, intercept } = s.fit;
      out.push({
        ...lineBase,
        name: `${name} fit`,
        z: 2,
        data: [lo, hi].map((x) => [toX(x), slope * x + intercept]),
        lineStyle: { width: 1, color, type: "dashed" },
        endLabel: { show: true, formatter: r2Text(s.fit.r2), color, fontSize: 11 },
      });
    }
    if (s.trend?.length) {
      out.push({
        ...lineBase,
        name: `${name} trend`,
        z: 3,
        data: s.trend.map(([x, y]) => [toX(x), y]),
        lineStyle: { width: 2.5, color, type: "solid" },
      });
    }
    return out;
  });

  return {
    ...baseOption(palette),
    useUTC: true,
    // A two-axis chart has the axis names in a row under the legend.
    grid: {
      left: 8,
      right: second ? 8 : Math.max(r2Room, 8),
      top: second ? NAMED_TOP : PLAIN_TOP,
      bottom: 28,
      containLabel: true,
    },
    // Only the points are listed, not the fit and trend lines. A color key: an entry does not hide its series.
    legend: {
      top: 0,
      left: 0,
      itemWidth: 12,
      itemHeight: 8,
      selectedMode: false,
      textStyle: { color: palette.textSecondary, fontSize: 12 },
      data: pointNames,
    },
    tooltip: {
      ...tooltipBase(palette),
      trigger: "item",
      ...(touch ? touchOptions().tooltip : {}),
      formatter: (params: unknown) => {
        const p = params as { seriesIndex: number; value: [number, number, number] };
        const i = p.seriesIndex;
        const s = data.series[i];
        if (!s || !Array.isArray(p.value)) return "";
        const [x, y, id] = p.value;
        const run = data.runs[id];
        const xValue = isTime ? x / DAY_MS : x;
        return `<div style="min-width:160px"><div style="color:${palette.muted};margin-bottom:2px">${run?.date ?? ""}${run?.name ? ` · ${escape(run.name)}` : ""}</div>${tooltipRow(colors[i], RUN_FIELD_META[data.x].label, format(data.x, xValue), palette)}${tooltipRow(colors[i], RUN_FIELD_META[s.field].label, format(s.field, y), palette)}</div>`;
      },
    },
    xAxis: {
      type: isTime ? "time" : "value",
      scale: true,
      ...axis,
      splitLine: { show: false },
      axisLabel: {
        ...axis.axisLabel,
        hideOverlap: true,
        ...(isTime ? {} : { formatter: (v: number) => format(data.x, v) }),
      },
    },
    yAxis: second
      ? [
          yAxis(fields[0], true, colors[0]),
          { ...yAxis(fields[axisOf.indexOf(1)], false, colors[axisOf.indexOf(1)]), offset: r2Room },
        ]
      : [yAxis(fields[0], true)],
    series: [...points, ...overlays],
  };
}
