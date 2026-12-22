import { MARK_TONES, MATERIAL, type Hue } from "./material";
import type { Sport } from "./metrics/sport";
import type { Intensity } from "./training/estimate";
import type { Phase } from "./training/skeleton";

// The one place colors are decided. Charts draw on canvas and cannot read CSS variables, so they read
// this palette directly; everything else gets the same values as CSS variables, generated from it by
// palette-css.ts (--sport-running, --status-done, ... and the Tailwind utilities that wrap them).
//
// One concept, one color: a metric has the same hue on every screen. Hues are shared between concepts
// only when they never appear in the same chart or legend, which chart-theme.test.ts checks per group.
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
  // Activity stream metrics; each gets its own panel, so these never share a plot. vo, gct, vr and
  // stride are the running dynamics: vertical oscillation, ground contact time, vertical ratio, step length.
  metric: {
    hr: string;
    speed: string;
    power: string;
    cadence: string;
    alt: string;
    vo: string;
    gct: string;
    vr: string;
    stride: string;
  };
  // The route map colored by a metric: one continuous ramp, low -> high, dark -> bright in both modes
  // (the basemap is light or dark, not the card), with a casing under the line that sets apart the
  // stops the basemap would swallow.
  route: { ramp: [string, string, string, string, string]; casing: string };
  // Metrics of the Health page (heart rate is `metric.hr` there too).
  health: {
    hrv: string;
    hrvAvg: string;
    spo2: string;
    respiration: string;
    battery: string;
    steps: string;
    weight: string;
  };
  // Fitness, fatigue and form of the training load model, and how well plan sessions were executed.
  training: { fitness: string; fatigue: string; form: string; execution: string };
  // Categorical slots for comparing activities (selection order), one per activity MAX_COMPARE allows.
  series: [string, string, string];
  // Sleep stages are nominal: four hues that stay apart as stacked neighbours.
  sleep: { deep: string; light: string; rem: string; awake: string };
  // Stress levels are ordinal: one ramp, rest -> high (anchor flips in dark mode).
  stress: [string, string, string, string];
  // Plan phases are ordinal too (taper < base < build < peak in load): one purple ramp. The phase is
  // also printed.
  phase: Record<Phase, string>;
  // Session intensity is ordinal as well (low < moderate < high): one teal ramp, apart from the traffic
  // light of `status` and from the purple phases drawn on the same tab.
  intensity: Record<Intensity, string>;
  // Traffic light for planned workouts and confirmations, plus the favorite star.
  status: { done: string; partial: string; missed: string; skipped: string; success: string; favorite: string };
  // Heart rate zones 1 to 5 are ordinal: one ramp, easy -> maximal (cool to hot; the anchor flips in dark mode like
  // the stress ramp). The time below zone 1 is drawn in `muted`.
  zone: [string, string, string, string, string];
  // Training load calendar: low -> high, and the cell of a day without load.
  heatmap: { ramp: [string, string, string]; empty: string };
};

type Mode = "light" | "dark";

const swatch = MATERIAL as Record<Hue, Record<number, string>>;

function build(mode: Mode): ChartPalette {
  const dark = mode === "dark";
  // A single mark of the hue, in the tone that reads on this mode's card.
  const mark = (hue: Hue) => swatch[hue][MARK_TONES[hue][dark ? 1 : 0]];
  // Ordinal ramps run pale -> dark on the white card and dim -> bright on the dark one.
  const ramp = (hue: Hue, light: number[], dim: number[]) => (dark ? dim : light).map((tone) => swatch[hue][tone]);
  const [taper, base, buildUp, peak] = ramp("deepPurple", [200, 400, 600, 800], [600, 400, 300, 200]);
  const [low, moderate, high] = ramp("teal", [300, 600, 800], [700, 400, 200]);

  return {
    surface: dark ? "#171717" : "#ffffff",
    text: dark ? "#f0efec" : "#0b0b0b",
    textSecondary: dark ? "#c3c2b7" : "#52514e",
    muted: "#898781",
    grid: dark ? "#2c2c2a" : "#e1e0d9",
    axis: dark ? "#383835" : "#c3c2b7",
    tooltipBg: dark ? "#1a1a19" : "#fcfcfb",
    tooltipBorder: dark ? "rgba(255,255,255,0.10)" : "rgba(11,11,11,0.10)",
    sport: {
      running: mark("blue"),
      cycling: mark("deepOrange"),
      hiking: mark("green"),
      racket: mark("amber"),
      swimming: mark("teal"),
      strength: mark("brown"),
      mindbody: mark("purple"),
      other: mark("grey"),
    },
    metric: {
      hr: mark("red"),
      speed: mark("blue"),
      power: mark("deepPurple"),
      cadence: mark("pink"),
      alt: mark("green"),
      vo: mark("teal"),
      gct: mark("amber"),
      vr: mark("indigo"),
      stride: mark("lightGreen"),
    },
    route: {
      ramp: [swatch.deepPurple[800], swatch.purple[600], swatch.deepOrange[600], swatch.orange[400], swatch.amber[400]],
      casing: dark ? "#f0efec" : "#2c2c2a",
    },
    health: {
      hrv: mark("indigo"),
      hrvAvg: mark("blueGrey"),
      spo2: mark("purple"),
      respiration: mark("teal"),
      battery: mark("lightBlue"),
      steps: mark("green"),
      weight: mark("blueGrey"),
    },
    training: { fitness: mark("indigo"), fatigue: mark("orange"), form: mark("teal"), execution: mark("pink") },
    series: [mark("blue"), mark("deepOrange"), mark("green")],
    sleep: { deep: mark("indigo"), light: mark("lightBlue"), rem: mark("purple"), awake: mark("amber") },
    stress: ramp("orange", [200, 400, 700, 900], [900, 700, 400, 200]) as ChartPalette["stress"],
    phase: { taper, base, build: buildUp, peak },
    intensity: { low, moderate, high },
    status: {
      done: mark("green"),
      partial: mark("amber"),
      missed: mark("red"),
      skipped: mark("blueGrey"),
      success: mark("green"),
      favorite: mark("amber"),
    },
    zone: [
      swatch.blue[dark ? 800 : 400],
      swatch.green[600],
      swatch.orange[dark ? 600 : 800],
      swatch.deepOrange[dark ? 300 : 800],
      swatch.red[dark ? 200 : 900],
    ],
    heatmap: {
      ramp: ramp("indigo", [100, 400, 800], [700, 400, 200]) as ChartPalette["heatmap"]["ramp"],
      empty: dark ? "#232322" : "#f0efec",
    },
  };
}

export const CHART_PALETTES: Record<Mode, ChartPalette> = { light: build("light"), dark: build("dark") };
