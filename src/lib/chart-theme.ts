import type { Sport } from "./metrics/sport";
import type { Intensity } from "./training/estimate";
import type { Phase } from "./training/skeleton";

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
  // Same idea for the split colors of the power and cadence charts: one purple and one pink ramp.
  powerRamp: [string, string, string, string];
  cadenceRamp: [string, string, string, string];
  // Plan phases are ordinal too (taper < base < build < peak in load): one purple ramp, which
  // keeps clear of the intensity colors drawn on the same tab. The phase is also printed.
  phase: Record<Phase, string>;
  // Session intensity, the same hues as the dots in the Week tab (Tailwind emerald/amber/red-500,
  // written out as sRGB because a canvas cannot read the classes). Identical in both modes.
  intensity: Record<Intensity, string>;
};

const INTENSITY: Record<Intensity, string> = { low: "#00bc7d", moderate: "#fe9a00", high: "#fb2c36" };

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
    powerRamp: ["#b8aeee", "#8c7fe0", "#6250d6", "#3b2f94"],
    cadenceRamp: ["#f4bcd1", "#ee95b8", "#e87ba4", "#a8325f"],
    phase: { taper: "#b8aeee", base: "#8c7fe0", build: "#6250d6", peak: "#3b2f94" },
    intensity: INTENSITY,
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
    powerRamp: ["#463d8c", "#6c5fd0", "#9085e9", "#c4bdf6"],
    cadenceRamp: ["#6b2c47", "#8f3a5f", "#d55181", "#f2a6c4"],
    phase: { taper: "#463d8c", base: "#6c5fd0", build: "#9085e9", peak: "#c4bdf6" },
    intensity: INTENSITY,
  },
};
