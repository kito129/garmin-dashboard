/** A zoom window in percent of the full axis, within 0..100. */
export type ZoomWindow = { start: number; end: number };

export const FULL_WINDOW: ZoomWindow = { start: 0, end: 100 };

const MIN_SPAN = 1;

/** Halve or double the span around the center; a window that leaves 0..100 slides back inside. */
export function zoomWindow(win: ZoomWindow, direction: "in" | "out"): ZoomWindow {
  const span = win.end - win.start;
  const center = (win.start + win.end) / 2;
  const next = direction === "in" ? Math.min(span, Math.max(MIN_SPAN, span / 2)) : Math.min(100, span * 2);
  let start = center - next / 2;
  let end = center + next / 2;
  if (start < 0) {
    end -= start;
    start = 0;
  }
  if (end > 100) {
    start -= end - 100;
    end = 100;
  }
  // Max with 0 guards float drift: a start a hair under 0 after the slide back is still 0.
  return { start: Math.max(0, start), end };
}
