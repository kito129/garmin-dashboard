import { describe, expect, it } from "vitest";
import { CHART_PALETTES, type ChartPalette, zoneColor } from "./chart-theme";
import { MATERIAL } from "./material";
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

describe.each(modes)("%s palette", (mode, p) => {
  const vars = paletteColors(p);

  it("is made of hex colors", () => {
    for (const value of Object.values(vars)) expect(value).toMatch(/^#[0-9a-f]{6}$/i);
  });

  // Ordinal scales: the stops climb in luminance with the value they stand for.
  const ramps: Record<string, string[]> = {
    restBand: p.restBand,
    phase: [p.phase.taper, p.phase.base, p.phase.build, p.phase.peak],
    heatmap: p.heatmap.ramp,
  };

  // Heart rate zones and the levels derived from them are fixed colors (Garmin's), not a ramp: the
  // hues are what people already know, so they do not climb in luminance.
  const levels: Record<string, string[]> = {
    zone: [p.zoneBelow, ...p.zone],
    stress: Object.values(p.stress),
    intensity: Object.values(p.intensity),
  };

  // Everything that is not part of a ramp, or drawn behind the map instead of on the card, is a single mark
  // on the card.
  const rampVars = new Set(
    Object.entries(vars)
      .filter(([name]) => /^--(rest-band|phase|heatmap-ramp|route-ramp|basemap)-/.test(name))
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

  it.each([...Object.entries(ramps).filter(([name]) => name !== "heatmap"), ...Object.entries(levels)])(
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

  it("uses the Garmin hues for heart rate zones", () => {
    const hues = [MATERIAL.grey, MATERIAL.blue, MATERIAL.green, MATERIAL.orange, MATERIAL.red];
    hues.forEach((hue, i) => expect(Object.values(hue), `zone ${i + 1}`).toContain(p.zone[i]));
  });

  it("draws the time below zone 1 in a neutral that is not the zone 1 grey", () => {
    expect(Object.values(MATERIAL.grey)).toContain(p.zoneBelow);
    // Two greys on one line: told apart by their value.
    expect(Math.abs(luminance(p.zoneBelow) - luminance(p.zone[0]))).toBeGreaterThan(0.1);
    expect(zoneColor(p, 0)).toBe(p.zoneBelow);
  });

  it("looks a zone up by number, and keeps a zone above 5 in zone 5", () => {
    expect([1, 2, 3, 4, 5].map((z) => zoneColor(p, z))).toEqual(p.zone);
    expect(zoneColor(p, 6)).toBe(p.zone[4]);
  });

  it("derives the stress levels from the zone colors", () => {
    expect(p.stress).toEqual({ rest: p.zone[0], low: p.zone[1], medium: p.zone[2], high: p.zone[4] });
  });

  it("draws the intensity levels in Google's blue, green and red", () => {
    const google =
      mode === "dark"
        ? { low: "#8AB4F8", moderate: "#81C995", high: "#F28B82" }
        : { low: "#4285F4", moderate: "#34A853", high: "#EA4335" };
    expect(p.intensity).toEqual(google);
  });

  it("keeps the calendar ramp from green at the low end to red at the high end", () => {
    const [low, , high] = p.heatmap.ramp;
    expect(hslOf(low).h).toBeGreaterThan(90);
    expect(hslOf(low).h).toBeLessThan(160);
    expect(Math.min(hslOf(high).h, 360 - hslOf(high).h)).toBeLessThan(15);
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
      p.health.stressAvg,
    ],
    "stress levels": Object.values(p.stress),
    "heart rate zones": [p.zoneBelow, ...p.zone],
    "training load": Object.values(p.training),
    "compare slots": p.series,
    "sleep stages": Object.values(p.sleep),
    "workout status": [p.status.done, p.status.partial, p.status.missed, p.status.skipped],
    // Moderate intensity is green like a done session, as the traffic light and the levels both
    // keep a label next to the color; the phase stays apart from both.
    "plan tab": [p.phase.build, p.status.done, p.status.partial, p.status.missed],
    "intensity levels and phase": [p.intensity.low, p.intensity.moderate, p.intensity.high, p.phase.build],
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
