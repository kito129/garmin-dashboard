import type { ChartPalette } from "@/lib/chart-theme";
import type { Zone } from "@/lib/metrics/zones";

export type ZonePiece = { gte?: number; lt?: number; color: string };

// The heart rate zones as the pieces of a piecewise visualMap: one color per zone, the time below zone 1 in the muted
// color. The first piece has no lower limit and the last none above, so no sample falls outside every piece (the FIT
// file closes the top zone at its upper limit, but a heart rate above it is still the top zone).
// null when no zone has a boundary (an activity summary has only the time in each zone): the line keeps its color.
export function zonePieces(zones: Zone[] | null | undefined, palette: ChartPalette): ZonePiece[] | null {
  if (!zones?.some((z) => z.low !== null || z.high !== null)) return null;
  return zones.map((z, i) => {
    const piece: ZonePiece = {
      color: z.zone === 0 ? palette.muted : palette.zone[Math.min(z.zone, palette.zone.length) - 1],
    };
    if (z.low !== null && i > 0) piece.gte = z.low;
    if (z.high !== null && i < zones.length - 1) piece.lt = z.high;
    return piece;
  });
}

// A piecewise visualMap that colors one series by its heart rate (dimension 1 of [x, y]). It has no control on screen:
// the zones are explained by the zones card, and the line only needs the colors.
export function zoneVisualMap(seriesIndex: number, pieces: ZonePiece[]) {
  return { type: "piecewise" as const, show: false, seriesIndex, dimension: 1, pieces };
}

type DrawnPanels = { metric: { key: string }; series: unknown[] }[];

// Where the heart rate series sits in the chart's series list (one series after another, in panel order).
function hrSeriesIndex(panels: DrawnPanels): number | undefined {
  let index = 0;
  for (const panel of panels) {
    if (panel.metric.key === "hr") return index;
    index += panel.series.length;
  }
  return undefined;
}

// The visualMap option for the panels as they are drawn, or undefined when there are no zones or no heart rate panel:
// the chart then has no visualMap and the line keeps its color.
export function hrVisualMap(panels: DrawnPanels, pieces: ZonePiece[] | null | undefined) {
  const index = hrSeriesIndex(panels);
  return pieces && index !== undefined ? [zoneVisualMap(index, pieces)] : undefined;
}

// The drawn series with the heart rate one freed of its fixed color: a color set on the series wins over the visualMap.
export function withZoneColors<S extends { lineStyle: object; itemStyle: object }>(
  series: S[],
  panels: DrawnPanels,
  pieces: ZonePiece[] | null | undefined,
): S[] {
  const index = hrSeriesIndex(panels);
  if (!pieces || index === undefined) return series;
  const without = <T extends object>(style: T) => {
    const { color: _color, ...rest } = style as T & { color?: unknown };
    return rest;
  };
  return series.map((s, i) =>
    i === index ? { ...s, lineStyle: without(s.lineStyle), itemStyle: without(s.itemStyle) } : s,
  );
}
