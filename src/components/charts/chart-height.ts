import { MOBILE_BREAKPOINT } from "@/hooks/use-mobile";

export type HeightPreset = "compact" | "normal" | "tall";

/**
 * The smallest a chart panel is drawn, on any screen. 36px of it is the title and axis gap, the rest (99px) is the
 * plot.
 */
export const MIN_PANEL_HEIGHT = 135;

const PRESETS: HeightPreset[] = ["compact", "normal", "tall"];
const DESKTOP_PANEL_HEIGHT: Record<HeightPreset, number> = { compact: MIN_PANEL_HEIGHT, normal: 180, tall: 240 };

/**
 * Height in pixels of a chart panel. Under the mobile breakpoint each preset drops one step, never below the
 * minimum.
 */
export function chartHeight(kind: "panel", width: number, preset: HeightPreset): number {
  const effective = width < MOBILE_BREAKPOINT ? PRESETS[Math.max(0, PRESETS.indexOf(preset) - 1)] : preset;
  return Math.max(MIN_PANEL_HEIGHT, DESKTOP_PANEL_HEIGHT[effective]);
}

/** The smallest a daily health chart is drawn on a phone. */
export const MIN_DAILY_HEIGHT = 160;

/**
 * Height in pixels of a daily chart. `base` is the desktop height; a phone takes 40px off, never below the minimum.
 * A base at or under the minimum is already small and stays as it is.
 */
export function dailyHeight(base: number, width: number): number {
  if (width >= MOBILE_BREAKPOINT || base <= MIN_DAILY_HEIGHT) return base;
  return Math.max(MIN_DAILY_HEIGHT, base - 40);
}
