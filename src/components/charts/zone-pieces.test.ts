import { describe, expect, it } from "vitest";
import { CHART_PALETTES } from "@/lib/chart-theme";
import type { Zone } from "@/lib/metrics/zones";
import { zonePieces, zoneVisualMap } from "./zone-pieces";

const palette = CHART_PALETTES.light;
const zone = (n: number, low: number | null, high: number | null): Zone => ({ zone: n, low, high, seconds: 60 });

describe("zonePieces", () => {
  it("turns zone boundaries into open-ended visualMap pieces", () => {
    const zones = [zone(0, null, 100), zone(1, 100, 120), zone(2, 120, null)];
    expect(zonePieces(zones, palette)).toEqual([
      { lt: 100, color: palette.zoneBelow },
      { gte: 100, lt: 120, color: palette.zone[0] },
      { gte: 120, color: palette.zone[1] },
    ]);
  });

  it("leaves the top zone open above its boundary, as a FIT file closes it at the zone's upper limit", () => {
    const zones = [
      zone(0, null, 100),
      zone(1, 100, 120),
      zone(2, 120, 140),
      zone(3, 140, 160),
      zone(4, 160, 175),
      zone(5, 175, 190),
    ];
    const pieces = zonePieces(zones, palette)!;
    expect(pieces.at(-1)).toEqual({ gte: 175, color: palette.zone[4] });
  });

  it("starts the first piece below its upper limit when nothing was spent under zone 1", () => {
    // The FIT parser leaves zone 0 out when no second was spent below zone 1.
    const zones = [zone(1, 100, 120), zone(2, 120, 140)];
    expect(zonePieces(zones, palette)).toEqual([
      { lt: 120, color: palette.zone[0] },
      { gte: 120, color: palette.zone[1] },
    ]);
  });

  it("returns null when no zone has a boundary", () => {
    const summaryOnly = [1, 2, 3, 4, 5].map((n) => zone(n, null, null));
    expect(zonePieces(summaryOnly, palette)).toBeNull();
    expect(zonePieces(null, palette)).toBeNull();
    expect(zonePieces([], palette)).toBeNull();
  });
});

describe("zoneVisualMap", () => {
  it("colors the heart rate of one series by piece, with no control on screen", () => {
    const pieces = [
      { lt: 120, color: "#111111" },
      { gte: 120, color: "#222222" },
    ];
    expect(zoneVisualMap(2, pieces)).toEqual({
      type: "piecewise",
      show: false,
      seriesIndex: 2,
      dimension: 1,
      pieces,
    });
  });
});
