# Chart frame with zoom buttons and responsive heights (#110)

Approved by the owner on 2026-12-14. Part of the chart revamp epic (#108), built on ADR 0009.

## Intent

Every chart page needs the same frame: zoom buttons, a zoom window that survives option changes, and panel heights that fit the screen. The activity Data chart is the first page on it, so the frame can be checked in Chrome. Later issues move the other pages.

## Goals and non-goals

- Goal: zoom in, out and reset buttons; a zoom window kept outside the option; `chartHeight` and `zoomWindow` as pure, tested functions.
- Non-goals: touch scrubbing, pinch zoom, full screen (#111); the metrics menu and saved preset (later issues); other pages; an `echarts.connect` group id (no scenario needs it yet).
- Anti-goal: a change in how the map highlight works. It follows the existing `datazoom` handler.

## Approaches

1. **Frame keeps the window, injects it into the option (chosen).** `EChart` stays on `notMerge`. A change of any option keeps the zoom because the frame writes `start` and `end` back into `dataZoom`.
2. Switch `EChart` to merge mode with `replaceMerge`. Smaller, but it changes every chart on every page and ECharts merge rules for removed panels are subtle.
3. Controlled zoom through a slider-only component. Drops the wheel behavior the page has today.

## Design

- `chart-height.ts`: `MIN_PANEL_HEIGHT = 135`. Desktop heights: compact 135, normal 180, tall 240. Under 768 px (the `use-mobile` breakpoint) each preset drops one step and never goes below 135. `chartHeight(kind, width, preset)` returns the height of one panel. `zoomWindow({ start, end }, "in" | "out")` narrows or widens around the center, clamped to 0 to 100.
- `chart-frame.tsx`: keeps the zoom window in a ref, updates it from `datazoom` events, and restores it with a `dataZoom` action after each option change (the chart sets options with `notMerge`, which resets the zoom). A `resetKey` prop resets it; the page passes the x-axis mode. Buttons dispatch a `dataZoom` action on the instance. They are hidden when `zoom` is false or the preset is `compact`.
- `echart.tsx` gives the frame access to the instance through `onReady`. `stream-panels.ts` drops `PANEL_HEIGHT`; `ZOOM_BAND` stays there as the slider band.
- `streams-chart.tsx` renders through the frame. The ADR's `s/m/l` names are mapped to `compact/normal/tall`; the ADR wording is fixed in a later change.

## Left to the builder

Button placement and icons (match the existing toolbar style), the zoom step size (default 50% of the current width), and how the frame reads the viewport width.
