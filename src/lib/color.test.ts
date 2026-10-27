import { describe, expect, it } from "vitest";
import { CHART_PALETTES } from "./chart-theme";
import { rampColor, rampGradientCss, valueDomain } from "./color";

describe("rampColor", () => {
  const stops = ["#000000", "#ff0000", "#ffffff"];

  it("returns the end stops at 0 and 1 and clamps outside", () => {
    expect(rampColor(stops, 0)).toBe("#000000");
    expect(rampColor(stops, 1)).toBe("#ffffff");
    expect(rampColor(stops, -3)).toBe("#000000");
    expect(rampColor(stops, 7)).toBe("#ffffff");
  });

  it("hits an inner stop exactly and interpolates between stops", () => {
    expect(rampColor(stops, 0.5)).toBe("#ff0000");
    expect(rampColor(stops, 0.25)).toBe("#800000");
    expect(rampColor(stops, 0.75)).toBe("#ff8080");
  });

  it("falls back to the first stop for NaN", () => {
    expect(rampColor(stops, Number.NaN)).toBe("#000000");
  });
});

describe("rampGradientCss", () => {
  it("lists the stops left to right", () => {
    expect(rampGradientCss(["#111111", "#eeeeee"])).toBe("linear-gradient(to right, #111111, #eeeeee)");
  });
});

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

describe.each(["hrRamp", "powerRamp", "cadenceRamp"] as const)("%s", (name) => {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };

  it("runs from pale to dark in light mode and from dim to bright in dark mode", () => {
    const light = CHART_PALETTES.light[name].map(luminance);
    const dark = CHART_PALETTES.dark[name].map(luminance);
    expect(light).toEqual([...light].sort((a, b) => b - a));
    expect(dark).toEqual([...dark].sort((a, b) => a - b));
  });

  it("keeps every stop visible against the card it sits on", () => {
    for (const palette of Object.values(CHART_PALETTES)) {
      for (const stop of palette[name]) expect(Math.abs(luminance(stop) - luminance(palette.surface))).toBeGreaterThan(0.12);
    }
  });

  it("is made of hex stops", () => {
    for (const palette of Object.values(CHART_PALETTES)) {
      expect(palette[name].every((c) => /^#[0-9a-f]{6}$/.test(c))).toBe(true);
    }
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
