# Overlay view for the activity chart (#114)

Approved by the owner on 2026-12-21. Part of the chart revamp epic (#108), built on the metrics menu (#113) and the saved preferences (#112).

## Intent

The owner wants to put two or three metrics with different units on one plot, for example heart rate against pace, with one y axis per metric, as the Suunto app does. The overlay is for seeing how metrics relate, not for reading values; the stacked panels stay the default.

## Goals and non-goals

- Goal: a Stack and Overlay choice and a picker for up to three overlay metrics, saved per sport. One plot with one y axis per metric, in the color of its line.
- Goal: the crosshair, the readout, the zoom window and the map dot behave as in the stacked view.
- Goal: every axis has the same number of grid intervals, and only the first axis draws grid lines, so the lines of all axes sit on the same rows.
- Non-goals: coloring a line by zone, the overlay on `/compare`, more than three metrics.
- Anti-goal: an overlay that is empty or cannot be left, or a save from one view that rewrites the other view's choices.

## Approaches

1. **A new `overlayOption` builder that shares the x axis, zoom and tooltip pieces with `stackedOption` (chosen).** The issue's first test names it, and the stacked view does not change.
2. A mode flag inside `stackedOption`. Two layouts in one function are harder to read and to test.

## Design

- `lib/metrics/axis.ts` or `overlay-option.ts`: `alignedRange(lo, hi, intervals, pace)` returns `{ min, max, interval }` with `(max - min) / interval === intervals`. It starts from the nice step for the span and takes the next nice step until the range covers the data. The overlay uses 4 intervals on every axis. `splitNumber` is only a hint to ECharts, so min, max and interval are always explicit.
- `stream-panels.ts`: the zoom pieces (inside and slider) and the shared axis pointer move into small exported helpers used by both builders. `stackedOption` output does not change.
- `overlay-option.ts`: `overlayOption({ panels, overlay, palette, formatX, tooltip, plotHeight, touch })` draws one grid and one x axis. `overlay` picks and orders at most three panels. The first y axis is on the left, the second and third on the right, the third with an `offset` so the two do not overlap. The name, labels, ticks and line of each axis use the color of its series. Only the first axis draws a split line. A metric flagged `inverse` (pace) keeps its flipped axis.
- `lib/charts/prefs.ts`: `toggleOverlay(overlay, key)` adds a metric up to three, removes one unless it is the last, and never goes past three; `defaultOverlay(visible)` is the first three visible metrics; `resolvePrefs` keeps an empty saved overlay empty and the page falls back to `defaultOverlay`, the way an empty `visible` falls back to every recorded metric. The menu now reports a patch (`{ visible }`, `{ overlay }`, `{ view }` or `{ height }`), and `prefsToSave` takes the patch: `visible` still merges into the saved list, `overlay` replaces the saved list (the limit of three makes a merge unclear, and the schema rejects four), `view` and `height` are written as given. A save from one view never rewrites a field it did not touch.
- `metrics-menu.tsx`: a Stack and Overlay choice at the top of the popover, so it also works in full screen. In the overlay view the rows are the overlay metrics in order (the first is the left axis), then the others; the checkboxes pick the overlay, the arrows reorder it, the last one stays, and with three picked the other boxes are disabled. A line says "Up to 3 metrics on one plot".
- `streams-chart.tsx`: draws the overlay when `prefs.view` is `overlay`. Switching the view saves only `view`; the overlay is saved when the athlete first edits it, until then it is `defaultOverlay(visible)`. The plot is two panels tall (grid height `2 × panelHeight − PANEL_GAP`), so three lines stay readable. The readout lists the overlay metrics in axis order; the map's tooltip is put at the middle of the plot.

## Left to the builder

The axis name placement, the right margin per axis, the width of the view choice on a phone.
