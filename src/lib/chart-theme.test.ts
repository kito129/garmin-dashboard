import { describe, expect, it } from "vitest";
import { CHART_PALETTES, type ChartPalette } from "./chart-theme";
import { paletteColors } from "./palette-css";

const modes = Object.entries(CHART_PALETTES) as [string, ChartPalette][];

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

// Relative luminance as defined by WCAG, for contrast ratios.
const wcagLuminance = (hex: string) => {
  const [r, g, b] = rgb(hex).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [wcagLuminance(a), wcagLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// Plain weighted luminance of the encoded values: the ordering ramps are judged by.
const luminance = (hex: string) => {
  const [r, g, b] = rgb(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

function hslOf(hex: string) {
  const [r, g, b] = rgb(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  return { h: (h * 60 + 360) % 360, s };
}

// Browns, greys and blue greys: told apart by their value, not their hue.
const isNeutral = (hex: string) => hslOf(hex).s < 0.3;
const hueGap = (a: string, b: string) => {
  const d = Math.abs(hslOf(a).h - hslOf(b).h);
  return Math.min(d, 360 - d);
};

describe.each(modes)("%s palette", (_mode, p) => {
  const vars = paletteColors(p);

  it("is made of hex colors", () => {
    for (const value of Object.values(vars)) expect(value).toMatch(/^#[0-9a-f]{6}$/i);
  });

  const ramps: Record<string, string[]> = {
    stress: p.stress,
    phase: [p.phase.taper, p.phase.base, p.phase.build, p.phase.peak],
    intensity: [p.intensity.low, p.intensity.moderate, p.intensity.high],
    heatmap: p.heatmap.ramp,
    // Heart rate zones 1 to 5; zone 0 (below zone 1) is drawn in the muted color.
    zone: p.zone,
  };

  // Everything that is not part of a ramp is a single mark on the card.
  const rampVars = new Set(
    Object.entries(vars)
      .filter(([name]) => /^--(stress|phase|intensity|heatmap-ramp|route-ramp|zone)-/.test(name))
      .map(([name]) => name),
  );

  it("keeps every single mark readable on the card", () => {
    for (const [name, value] of Object.entries(vars)) {
      if (rampVars.has(name) || name === "--heatmap-empty") continue;
      expect(contrast(value, p.surface), name).toBeGreaterThanOrEqual(2);
    }
  });

  it.each(Object.entries(ramps))(
    "runs the %s ramp from pale to dark on white and dim to bright on dark",
    (_name, ramp) => {
      const lum = ramp.map(luminance);
      const dark = p.surface !== "#ffffff";
      expect(lum).toEqual([...lum].sort((a, b) => (dark ? a - b : b - a)));
      expect(new Set(ramp).size).toBe(ramp.length);
    },
  );

  it.each(Object.entries(ramps).filter(([name]) => name !== "heatmap"))(
    "keeps every %s stop visible against the card",
    (_name, ramp) => {
      for (const stop of ramp) expect(Math.abs(luminance(stop) - luminance(p.surface))).toBeGreaterThan(0.12);
    },
  );

  // The route ramp sits on a map, not on the card: it always climbs from dark to bright, so a high
  // value reads as hot on either basemap.
  it("runs the route ramp from dark to bright with distinct stops", () => {
    const lum = p.route.ramp.map(luminance);
    expect(lum).toEqual([...lum].sort((a, b) => a - b));
    expect(new Set(p.route.ramp).size).toBe(p.route.ramp.length);
  });

  it("sets the route casing apart from the end of the ramp that matches the basemap", () => {
    const dark = p.surface !== "#ffffff";
    // A light basemap swallows the bright end, a dark one the dark end.
    const swallowed = dark ? p.route.ramp[0] : p.route.ramp.at(-1)!;
    expect(contrast(p.route.casing, swallowed)).toBeGreaterThanOrEqual(3);
  });

  it("keeps the whole calendar ramp apart from an empty day", () => {
    for (const stop of p.heatmap.ramp)
      expect(Math.abs(luminance(stop) - luminance(p.heatmap.empty))).toBeGreaterThan(0.04);
  });

  // Concepts that can share a chart or a legend must not share a hue. Elsewhere hues repeat on purpose:
  // there are about 30 concepts and 15 Material hues.
  const groups: Record<string, string[]> = {
    sports: Object.values(p.sport),
    "activity metrics": Object.values(p.metric),
    // hrvAvg and weight are neutral blue greys, told apart by their chart, not their hue.
    "health charts": [
      p.metric.hr,
      p.health.hrv,
      p.health.spo2,
      p.health.respiration,
      p.health.battery,
      p.health.steps,
      p.stress[2],
    ],
    "training load": Object.values(p.training),
    "compare slots": p.series,
    "sleep stages": Object.values(p.sleep),
    "workout status": [p.status.done, p.status.partial, p.status.missed, p.status.skipped],
    "plan tab": [p.intensity.moderate, p.phase.build, p.status.done, p.status.partial, p.status.missed],
  };

  it.each(Object.entries(groups))("keeps %s apart", (_name, colors) => {
    const unique = [...new Set(colors)];
    expect(unique.length).toBe(colors.length);
    const tinted = unique.filter((c) => !isNeutral(c));
    for (let i = 0; i < tinted.length; i++) {
      for (let j = i + 1; j < tinted.length; j++) {
        expect(hueGap(tinted[i], tinted[j]), `${tinted[i]} vs ${tinted[j]}`).toBeGreaterThanOrEqual(20);
      }
    }
  });
});

describe("palette", () => {
  it("defines the same colors in both modes", () => {
    expect(Object.keys(paletteColors(CHART_PALETTES.light))).toEqual(Object.keys(paletteColors(CHART_PALETTES.dark)));
  });

  it("gives each metric one color across the app", () => {
    const { light } = CHART_PALETTES;
    expect(light.series[0]).toBe(light.sport.running);
    expect(light.series[1]).toBe(light.sport.cycling);
    expect(light.status.success).toBe(light.status.done);
    expect(light.status.favorite).toBe(light.status.partial);
  });
});
