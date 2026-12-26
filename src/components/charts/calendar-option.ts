import { format } from "date-fns";
import type { ChartPalette } from "@/lib/chart-theme";
import type { CalendarData } from "@/lib/contract/training";
import { touchOptions } from "./chart-touch";
import { baseOption, tooltipBase, type EChartsOption } from "./echart";
import { tooltipRow } from "./stream-panels";

// Calendar heatmap of daily training load: one sequential hue, light (little) to dark (a lot).
// `touch` keeps the tooltip on screen after a finger lifts; leave it off for a mouse.
export function calendarOption({
  calendar,
  from,
  to,
  palette,
  touch = false,
}: {
  calendar: CalendarData;
  from: string;
  to: string;
  palette: ChartPalette;
  touch?: boolean;
}): EChartsOption {
  const { days: data, max } = calendar;
  return {
    ...baseOption(palette),
    tooltip: {
      ...tooltipBase(palette),
      ...(touch ? touchOptions().tooltip : {}),
      formatter: (params: unknown) => {
        const [date, load] = (params as { value: [string, number] }).value;
        return `${format(new Date(`${date}T12:00:00`), "EEE d MMM yyyy")}${tooltipRow(palette.heatmap.ramp[1], "Training load", String(Math.round(load)), palette)}`;
      },
    },
    visualMap: {
      show: false,
      min: 0,
      max,
      inRange: { color: palette.heatmap.ramp },
    },
    calendar: {
      range: [from, to],
      top: 24,
      left: 36,
      right: 8,
      cellSize: ["auto", 14],
      splitLine: { show: false },
      itemStyle: { color: palette.heatmap.empty, borderColor: palette.surface, borderWidth: 2 },
      dayLabel: { firstDay: 1, nameMap: ["S", "M", "T", "W", "T", "F", "S"], color: palette.muted, fontSize: 10 },
      monthLabel: { color: palette.muted, fontSize: 11 },
      yearLabel: { show: false },
    },
    series: [{ type: "heatmap", coordinateSystem: "calendar", data }],
  };
}
