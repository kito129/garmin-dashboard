import { describe, expect, it } from "vitest";
import { CHART_PALETTES } from "./chart-theme";
import { valueDomain } from "./color";

describe("valueDomain", () => {
  it("spans the non-null values", () => {
    expect(valueDomain([null, 140, 160, null, 150], 8)).toEqual({ min: 140, max: 160 });
  });

  it("returns null when there is nothing to scale", () => {
    expect(valueDomain([], 8)).toBeNull();
    expect(valueDomain([null, null], 8)).toBeNull();
  });

  it("widens a span narrower than the minimum around its midpoint", () => {
    expect(valueDomain([150, 150], 8)).toEqual({ min: 146, max: 154 });
    expect(valueDomain([148, 152], 8)).toEqual({ min: 146, max: 154 });
  });
});

describe("phase and intensity colors", () => {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ordered = (p: (typeof CHART_PALETTES)["light"]) => [p.phase.taper, p.phase.base, p.phase.build, p.phase.peak];

  it("runs the phase ramp from taper to peak, pale to dark in light mode and dim to bright in dark", () => {
    const light = ordered(CHART_PALETTES.light).map(luminance);
    const dark = ordered(CHART_PALETTES.dark).map(luminance);
    expect(light).toEqual([...light].sort((a, b) => b - a));
    expect(dark).toEqual([...dark].sort((a, b) => a - b));
  });

  it("keeps every phase visible against the card", () => {
    for (const p of Object.values(CHART_PALETTES)) {
      for (const color of ordered(p)) expect(Math.abs(luminance(color) - luminance(p.surface))).toBeGreaterThan(0.12);
    }
  });

  it("uses hex values, distinct within each set", () => {
    for (const p of Object.values(CHART_PALETTES)) {
      for (const set of [Object.values(p.phase), Object.values(p.intensity)]) {
        expect(set.every((c) => /^#[0-9a-f]{6}$/.test(c))).toBe(true);
        expect(new Set(set).size).toBe(set.length);
      }
    }
  });

  it("shares the intensity colors across modes", () => {
    expect(CHART_PALETTES.light.intensity).toEqual(CHART_PALETTES.dark.intensity);
  });
});
