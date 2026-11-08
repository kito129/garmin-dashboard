import { CHART_PALETTES, type ChartPalette } from "./chart-theme";

// Chrome colors (card, text, grid) are the shadcn tokens in globals.css, which Tailwind already reads.
const CHROME: (keyof ChartPalette)[] = [
  "surface",
  "text",
  "textSecondary",
  "muted",
  "grid",
  "axis",
  "tooltipBg",
  "tooltipBorder",
];

const kebab = (key: string) => key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

// Every palette color under a variable name: sport.running -> --sport-running, hrvAvg -> --health-hrv-avg,
// and a list is numbered from 1 (series[0] -> --series-1, heatmap.ramp[2] -> --heatmap-ramp-3).
export function paletteColors(palette: ChartPalette): Record<string, string> {
  const vars: Record<string, string> = {};
  const add = (name: string, value: unknown) => {
    if (typeof value === "string") vars[`--${name}`] = value;
    else if (Array.isArray(value)) value.forEach((v, i) => add(`${name}-${i + 1}`, v));
    else if (value && typeof value === "object") {
      for (const [key, v] of Object.entries(value)) add(`${name}-${kebab(key)}`, v);
    }
  };
  for (const [group, value] of Object.entries(palette)) {
    if (!CHROME.includes(group as keyof ChartPalette)) add(kebab(group), value);
  }
  return vars;
}

// The groups HTML reads: sport icons and dots, the zone bars (--metric-*), compare marks, and the
// status and intensity utilities (bg-status-done). The rest is only drawn on canvas.
const EXPOSED = ["sport", "metric", "series", "intensity", "status"];

export function paletteVars(palette: ChartPalette): Record<string, string> {
  return Object.fromEntries(
    Object.entries(paletteColors(palette)).filter(([name]) => EXPOSED.some((group) => name.startsWith(`--${group}-`))),
  );
}

const block = (selector: string, vars: Record<string, string>) =>
  `${selector}{${Object.entries(vars)
    .map(([name, value]) => `${name}:${value};`)
    .join("")}}`;

// The stylesheet for the document head. `.dark` comes second so it wins over `:root` at equal specificity.
export const paletteCss = () =>
  block(":root", paletteVars(CHART_PALETTES.light)) + block(".dark", paletteVars(CHART_PALETTES.dark));
