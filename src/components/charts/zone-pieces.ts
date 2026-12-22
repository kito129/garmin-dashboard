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

// The visualMap option for the panels as they are drawn (one series after another, in panel order), or undefined when
// there are no zones or no heart rate panel: the chart then has no visualMap and the line keeps its color.
export function hrVisualMap(
  panels: { metric: { key: string }; series: unknown[] }[],
  pieces: ZonePiece[] | null | undefined,
) {
  if (!pieces) return undefined;
  let seriesIndex = 0;
  for (const panel of panels) {
    if (panel.metric.key === "hr") return [zoneVisualMap(seriesIndex, pieces)];
    seriesIndex += panel.series.length;
  }
  return undefined;
}
