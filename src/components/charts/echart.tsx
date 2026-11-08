"use client";

import { BarChart, CustomChart, HeatmapChart, LineChart, ScatterChart } from "echarts/charts";
import {
  AxisPointerComponent,
  CalendarComponent,
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  TooltipComponent,
  VisualMapComponent,
} from "echarts/components";
import * as echarts from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import ReactEChartsCore from "echarts-for-react/lib/core";
import { useTheme } from "next-themes";
import { CHART_PALETTES, type ChartPalette } from "@/lib/chart-theme";

echarts.use([
  LineChart,
  BarChart,
  CustomChart,
  ScatterChart,
  HeatmapChart,
  GridComponent,
  TooltipComponent,
  AxisPointerComponent,
  DataZoomComponent,
  LegendComponent,
  MarkLineComponent,
  MarkAreaComponent,
  CalendarComponent,
  VisualMapComponent,
  CanvasRenderer,
]);

export type EChartsOption = echarts.EChartsCoreOption;
export type EChartsInstance = echarts.ECharts;
type EventHandlers = Record<string, (params: unknown, chart: echarts.ECharts) => void>;

export function useChartPalette(): ChartPalette {
  const { resolvedTheme } = useTheme();
  return CHART_PALETTES[resolvedTheme === "dark" ? "dark" : "light"];
}

// Shared chrome so every chart has the same recessive axes, hairline grid and tooltip.
export function baseOption(p: ChartPalette): EChartsOption {
  return {
    backgroundColor: "transparent",
    animation: false,
    textStyle: { fontFamily: "var(--font-sans), system-ui, sans-serif", color: p.textSecondary },
    tooltip: {
      backgroundColor: p.tooltipBg,
      borderColor: p.tooltipBorder,
      textStyle: { color: p.text, fontSize: 12 },
      extraCssText: "box-shadow: 0 4px 16px rgba(0,0,0,0.12); border-radius: 8px;",
    },
  };
}

// The shared tooltip look (colors, shadow, rounded corners), to spread under a chart's own options.
export function tooltipBase(p: ChartPalette): object {
  return baseOption(p).tooltip as object;
}

export function axisStyle(p: ChartPalette) {
  return {
    axisLine: { lineStyle: { color: p.axis } },
    axisTick: { show: false },
    axisLabel: { color: p.muted, fontSize: 11 },
    splitLine: { lineStyle: { color: p.grid, width: 1, type: "solid" as const } },
  };
}

export function EChart({
  option,
  height,
  onEvents,
  onReady,
  className,
}: {
  option: EChartsOption;
  height: number;
  onEvents?: EventHandlers;
  // The chart instance, for driving it from outside (e.g. moving the cursor from the route map).
  onReady?: (chart: EChartsInstance) => void;
  className?: string;
}) {
  return (
    <ReactEChartsCore
      echarts={echarts}
      option={option}
      notMerge
      lazyUpdate
      onEvents={onEvents}
      onChartReady={onReady}
      style={{ height, width: "100%" }}
      className={className}
      opts={{ renderer: "canvas" }}
    />
  );
}
