# Chart frame with zoom buttons and responsive heights Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `ChartFrame` (zoom in, out, reset; a zoom window that survives option changes; responsive panel heights) and put the activity Data chart on it.

**Architecture:** Two pure modules (`chart-height.ts`, `chart-zoom.ts`) carry the numbers and are unit tested. `stackedOption` takes the panel height as a parameter. `ChartFrame` keeps the zoom window in a ref, restores it after every option change with a `dataZoom` action, and drives the buttons with the same action, so the page's existing `datazoom` handler (map highlight) fires unchanged.

**Tech Stack:** Next 16, React 19, ECharts 6.1 through `echarts-for-react`, vitest (node, no component tests), lucide-react, shadcn `Button`.

**Spec:** `docs/superpowers/specs/2026-12-14-chart-frame-design.md` (issue #110, ADR `docs/adr/0009-chart-layer.md`).

## Global Constraints

- Phone floor: `MIN_PANEL_HEIGHT = 135` px. Desktop heights: compact 135, normal 180, tall 240. Under 768 px each preset drops one step, never below 135.
- Zoom window is `{ start, end }` in percent, clamped to 0..100.
- `EChart` keeps `notMerge`; no other page is touched.
- Tests are `*.test.ts` in the node environment. No component test setup.
- No ADR numbers in code or comments. Plain-sentence commits; `npm run check && git commit` each time; branch `chore/110-chart-frame-zoom-heights`.

## Review Focus

- Zoom out near an edge (`{0,10}`, `{90,100}`) keeps the window inside 0..100 and keeps its widened span.
- Zoom in repeatedly never collapses to zero width (minimum span 1).
- Width exactly 768 is desktop, 767 is phone.
- A palette change (theme switch) or panel add/remove while zoomed keeps the window; the map highlight follows because the restore fires `datazoom`.
- A new `resetKey` (x axis mode) returns to the whole range.
- `zoom={false}` and the `compact` preset show no buttons.
- A new `onEvents` object only rebinds events in `echarts-for-react` 3 (it disposes the chart only when `theme` or `opts` change, read in `node_modules/echarts-for-react/lib/core.js`), so the frame needs no memoized handlers; the restore's `datazoom` re-rendering the page must not reset the zoom.

---

### Task 1: `chartHeight`

**Files:**

- Create: `src/components/charts/chart-height.ts`, `src/components/charts/chart-height.test.ts`
- Modify: `src/hooks/use-mobile.ts:3` (export `MOBILE_BREAKPOINT`)

**Interfaces:**

- Produces: `MIN_PANEL_HEIGHT: number`, `type HeightPreset = "compact" | "normal" | "tall"`, `chartHeight(kind: "panel", width: number, preset: HeightPreset): number`.

- [ ] **Step 1: Write the failing test** named "chartHeight gives a phone panel at least the minimum height and a tall preset more" with the issue's three assertions (`chartHeight("panel", 390, "normal") >= MIN_PANEL_HEIGHT`; 1280 normal > 390 normal; 390 tall > 390 normal). Add one test for the boundary: 768 returns the desktop value, 767 the phone value; and one that no preset at any width is below `MIN_PANEL_HEIGHT`.
- [ ] **Step 2: Run** `npx vitest run src/components/charts/chart-height.test.ts`. Expected: FAIL, module missing.
- [ ] **Step 3: Implement** `chart-height.ts` with a desktop table `{ compact: 135, normal: 180, tall: 240 }`; phone is one step down the ordered presets, floored at `MIN_PANEL_HEIGHT`. Phone means `width < MOBILE_BREAKPOINT`. Add `export` to the constant in `use-mobile.ts`.
- [ ] **Step 4: Run** the test again. Expected: PASS.
- [ ] **Step 5: Commit** "Add chartHeight with the phone minimum panel height and three presets."

### Task 2: `zoomWindow`

**Files:**

- Create: `src/components/charts/chart-zoom.ts`, `src/components/charts/chart-zoom.test.ts`

**Interfaces:**

- Produces: `type ZoomWindow = { start: number; end: number }`, `FULL_WINDOW: ZoomWindow` (`{0, 100}`), `zoomWindow(win: ZoomWindow, direction: "in" | "out"): ZoomWindow`.

- [ ] **Step 1: Write the failing tests.** `zoomWindow({start:20,end:40},"out")` equals `{10,50}`; `"in"` equals `{25,35}`; `{0,100}` out stays `{0,100}`; `{0,10}` out equals `{0,20}`; `{90,100}` out equals `{80,100}`; ten `"in"` steps from `{0,100}` never give `end - start < 1`.
- [ ] **Step 2: Run** `npx vitest run src/components/charts/chart-zoom.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `zoomWindow`: halve or double the span around the center, minimum span 1, and when a side leaves 0..100 shift the window back inside instead of clipping it.
- [ ] **Step 4: Run** the test. Expected: PASS.
- [ ] **Step 5: Commit** "Add zoomWindow to narrow and widen a zoom window within 0 to 100."

### Task 3: `stackedOption` takes the panel height

**Files:**

- Modify: `src/components/charts/stream-panels.ts` (remove `PANEL_HEIGHT`, keep `ZOOM_BAND`, add a `panelHeight: number` parameter)
- Create: `src/components/charts/stream-panels.test.ts`
- Modify: `src/app/(app)/activities/[id]/streams-chart.tsx` (temporary: pass `MIN_PANEL_HEIGHT` so the build stays green; Task 4 replaces it)

**Interfaces:**

- Consumes: `MIN_PANEL_HEIGHT` from Task 1.
- Produces: `stackedOption({ panels, palette, formatX, tooltip, panelHeight })`.

- [ ] **Step 1: Write the failing test.** With two panels built from the first metric of the catalogue in `src/lib/metrics/stream-metrics.ts` and `CHART_PALETTES.light`, `panelHeight: 180` gives `grid[1].top === 24 + 180` and `grid[1].height === 180 - 36`; the comment on the 36 px title gap stays true.
- [ ] **Step 2: Run** `npx vitest run src/components/charts/stream-panels.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the parameter and replace the `PANEL_HEIGHT` uses inside the builder. Update the comment that explains the 135 px: it now lives in `MIN_PANEL_HEIGHT`.
- [ ] **Step 4: Run** `npx vitest run src/components/charts`. Expected: PASS.
- [ ] **Step 5: Commit** "Let stackedOption take the panel height."

### Task 4: `ChartFrame` and the activity Data chart

**Files:**

- Create: `src/components/charts/chart-frame.tsx`
- Modify: `src/app/(app)/activities/[id]/streams-chart.tsx`

**Interfaces:**

- Consumes: `chartHeight`, `HeightPreset`, `MIN_PANEL_HEIGHT` (Task 1); `zoomWindow`, `FULL_WINDOW`, `ZoomWindow` (Task 2); `stackedOption` with `panelHeight` (Task 3); `EChart`, `EChartsInstance`, `EChartsOption` from `echart.tsx`.
- Produces: `usePanelHeight(preset?: HeightPreset): number` and `ChartFrame({ option, height, zoom?, preset?, resetKey?, onEvents?, onReady? })`. `zoom` defaults to true, `preset` to `"normal"`.

- [ ] **Step 1: Implement `usePanelHeight`** with `useSyncExternalStore` on `window` resize. The snapshot is the height number itself, so a resize re-renders only when it changes; the server snapshot uses `MOBILE_BREAKPOINT` as the width.
- [ ] **Step 2: Implement `ChartFrame`.** The exported component renders an inner component with `key={resetKey}`, which resets the window by remounting. The inner one keeps the instance and the window in refs. It wraps `onEvents` so a `datazoom` event first stores `start` and `end` read from `instance.getOption().dataZoom[0]` (as `streams-chart.tsx` does today), then calls the caller's handler. A `useLayoutEffect` keyed on `option` dispatches `{ type: "dataZoom", start, end }` when the stored window is not `FULL_WINDOW`. Buttons (`Button` `variant="outline"` `size="icon-xs"`, icons `ZoomIn`, `ZoomOut`, `RotateCcw`, each with an `aria-label`) sit top right of a `relative` wrapper and dispatch the same action with `zoomWindow(...)` or `FULL_WINDOW`. They render only when `zoom` is true and `preset !== "compact"`. If the restore does not stick because `EChart` uses `lazyUpdate`, set `lazyUpdate` off in `echart.tsx` for the frame only.
- [ ] **Step 3: Move `streams-chart.tsx` onto the frame.** Add an optional `preset` prop, call `usePanelHeight(preset)`, pass `panelHeight` into `stackedOption` (replacing the temporary `MIN_PANEL_HEIGHT`), use `24 + panelHeight / 2` for the `showTip` y, and render `ChartFrame` with `height={panels.length * panelHeight + ZOOM_BAND}`, `resetKey={mode}` and the existing handlers.
- [ ] **Step 4: Run** `npm run check`. Expected: exit 0.
- [ ] **Step 5: Commit** "Add ChartFrame and render the activity Data chart through it."

### Task 5: Check it in the running app

**Files:** none.

- [ ] **Step 1: Start** the app with the `run-prod-copy` skill and `GARMIN_API_KEY= API_KEY=`. Open a run with GPS.
- [ ] **Step 2: Walk** each scenario of #110 at 1280 px and at 390 px: zoom in, out, reset move the window and the map highlight; toggling the x axis resets the zoom; a theme switch keeps the zoom; panel height is at least 135 px on the phone and taller on the desktop. Check the phone value against `docs/adr/0009-chart-layer.md`.
- [ ] **Step 3: Read** the dev server output for new errors or warnings. The `otel-lgtm` service is not in the compose files yet, so this is the signal source; say so in the PR body.
- [ ] **Step 4: Walk** one neighbouring journey the change did not touch (the splits card on the same page).
