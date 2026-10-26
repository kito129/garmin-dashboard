import type { Sport } from "./metrics/sport";

// Charts draw on canvas and cannot read CSS variables, so the palette lives here as well.
// Sport colors must match the --sport-* tokens in globals.css (validated categorical palette:
// adjacent pairs pass CVD and normal-vision checks in both modes).
export type ChartPalette = {
  // Card background: the color of the 2px gap between stacked segments.
  surface: string;
  text: string;
  textSecondary: string;
  muted: string;
  grid: string;
  axis: string;
  tooltipBg: string;
  tooltipBorder: string;
  sport: Record<Sport, string>;
  // One color per metric; each metric gets its own panel, so these never share a plot.
  metric: { hr: string; speed: string; power: string; cadence: string; alt: string; temp: string; dynamics: string };
  // Categorical slots for comparing activities (selection order).
  series: string[];
  // Sleep stages are nominal: the first four categorical slots, validated as adjacent pairs.
  sleep: { deep: string; light: string; rem: string; awake: string };
  // Stress levels are ordinal: one blue ramp, rest -> high (anchor flips in dark mode).
  stress: [string, string, string, string];
  // Heart rate is ordinal too: one red ramp, low -> high (anchor flips in dark mode).
  hrRamp: [string, string, string, string];
};

export const CHART_PALETTES: Record<"light" | "dark", ChartPalette> = {
  light: {
    surface: "#ffffff",
    text: "#0b0b0b",
    textSecondary: "#52514e",
    muted: "#898781",
    grid: "#e1e0d9",
    axis: "#c3c2b7",
    tooltipBg: "#fcfcfb",
    tooltipBorder: "rgba(11,11,11,0.10)",
    sport: {
      running: "#2a78d6",
      cycling: "#eb6834",
      hiking: "#1baf7a",
      racket: "#eda100",
      swimming: "#e87ba4",
      strength: "#008300",
      mindbody: "#6250d6",
      other: "#898781",
    },
    metric: {
      hr: "#e34948",
      speed: "#2a78d6",
      power: "#6250d6",
      cadence: "#e87ba4",
      alt: "#008300",
      temp: "#eb6834",
      dynamics: "#1baf7a",
    },
    series: ["#2a78d6", "#eb6834", "#1baf7a", "#eda100"],
    sleep: { deep: "#2a78d6", light: "#eb6834", rem: "#1baf7a", awake: "#eda100" },
    stress: ["#86b6ef", "#3987e5", "#1c5cab", "#0d366b"],
    hrRamp: ["#f4c2bc", "#ec8a85", "#e34948", "#9c2223"],
  },
  dark: {
    surface: "#171717",
    text: "#f0efec",
    textSecondary: "#c3c2b7",
    muted: "#898781",
    grid: "#2c2c2a",
    axis: "#383835",
    tooltipBg: "#1a1a19",
    tooltipBorder: "rgba(255,255,255,0.10)",
    sport: {
      running: "#3987e5",
      cycling: "#d95926",
      hiking: "#199e70",
      racket: "#c98500",
      swimming: "#d55181",
      strength: "#008300",
      mindbody: "#9085e9",
      other: "#898781",
    },
    metric: {
      hr: "#e66767",
      speed: "#3987e5",
      power: "#9085e9",
      cadence: "#d55181",
      alt: "#008300",
      temp: "#d95926",
      dynamics: "#199e70",
    },
    series: ["#3987e5", "#d95926", "#199e70", "#c98500"],
    sleep: { deep: "#3987e5", light: "#d95926", rem: "#199e70", awake: "#c98500" },
    stress: ["#184f95", "#2a78d6", "#5598e7", "#9ec5f4"],
    hrRamp: ["#6b3333", "#8c3b3b", "#e66767", "#f6aaaa"],
  },
};
