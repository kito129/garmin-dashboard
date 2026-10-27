import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CHART_PALETTES } from "./chart-theme";
import { paletteCss, paletteVars } from "./palette-css";

const light = paletteVars(CHART_PALETTES.light);

describe("paletteVars", () => {
  it("names a color after its group and key", () => {
    expect(light["--sport-running"]).toBe(CHART_PALETTES.light.sport.running);
    expect(light["--metric-hr"]).toBe(CHART_PALETTES.light.metric.hr);
    expect(light["--status-done"]).toBe(CHART_PALETTES.light.status.done);
    expect(light["--intensity-low"]).toBe(CHART_PALETTES.light.intensity.low);
  });

  it("writes camelCase keys in kebab case", () => {
    expect(light["--health-hrv-avg"]).toBe(CHART_PALETTES.light.health.hrvAvg);
  });

  it("numbers lists from 1", () => {
    expect(light["--series-1"]).toBe(CHART_PALETTES.light.series[0]);
    expect(light["--stress-4"]).toBe(CHART_PALETTES.light.stress[3]);
    expect(light["--heatmap-ramp-3"]).toBe(CHART_PALETTES.light.heatmap.ramp[2]);
  });

  it("leaves the card and text colors to the shadcn tokens", () => {
    expect(Object.keys(light).filter((n) => /surface|text|grid|axis|tooltip|muted/.test(n))).toEqual([]);
  });
});

describe("paletteCss", () => {
  const css = paletteCss();

  it("sets the light colors on :root and the dark ones on .dark, in that order", () => {
    const [root, dark] = [css.indexOf(":root{"), css.indexOf(".dark{")];
    expect(root).toBe(0);
    expect(dark).toBeGreaterThan(root);
    expect(css.slice(root, dark)).toContain(`--sport-running:${CHART_PALETTES.light.sport.running};`);
    expect(css.slice(dark)).toContain(`--sport-running:${CHART_PALETTES.dark.sport.running};`);
  });
});

describe("globals.css", () => {
  const css = readFileSync("src/app/globals.css", "utf8");

  it("maps every palette variable to a Tailwind color, so bg-status-done and friends exist", () => {
    for (const name of Object.keys(light)) {
      expect(css, name).toContain(`--color-${name.slice(2)}: var(${name});`);
    }
  });

  it("does not set palette colors by hand any more", () => {
    for (const name of Object.keys(light)) expect(css, name).not.toMatch(new RegExp(`^\\s*${name}:`, "m"));
  });
});
