# Chart overlay view Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the owner draw up to three activity metrics on one plot, each with its own color-matched y axis, saved per sport.

**Architecture:** A new pure builder `overlayOption` shares the zoom and axis-pointer pieces with `stackedOption`. `alignedRange` gives every axis the same number of grid intervals. The menu reports patches instead of whole preference objects, so a save from one view never rewrites the other view's fields. `StreamsChart` picks the builder from the saved `view`.

**Tech Stack:** Next 16, React 19, ECharts 6.1 through `echarts-for-react`, TanStack Query, shadcn `Popover`, `Checkbox`, `ToggleGroup`, `Button`, vitest (node, no component tests).

**Spec:** `docs/superpowers/specs/2026-12-21-chart-overlay-design.md` (issue #114; menu from #113, saved choices from #112).

## Global Constraints

- At most three overlay metrics (`MAX_OVERLAY_METRICS` in `src/lib/charts/prefs.ts`); the overlay always has at least one. Every overlay axis has exactly 4 grid intervals (`OVERLAY_INTERVALS = 4`), with explicit `min`, `max` and `interval`; `splitNumber` is not used.
- First y axis on the left, the second and third on the right, the third with `offset > 0`. Name, labels, ticks and axis line use the series color. Only the first axis has a split line.
- `stackedOption` output does not change (its tests keep passing); `/compare` is not touched.
- The preferences shape stays `SportChartPrefs` (`{ view, visible, overlay, height }`). `view`, `visible`, `overlay` and `height` are each written only by a patch that names them.
- Colors come from the palette; no hex or Tailwind palette classes for data colors. Use the existing shadcn components.
- Tests are `*.test.ts` in the node environment. No component test setup.
- No ADR numbers in code or comments. Plain-sentence commits; `npm run check && git commit` each time; branch `feat/114-chart-overlay`.

## Review Focus

- A flat or nearly flat series (all values equal) still gets a valid range with 4 intervals.
- Pace keeps its inverted axis and its mm:ss labels; the aligned range uses the pace steps, so ticks fall on whole 5, 10, 15 ... seconds.
- An overlay key the activity did not record is skipped; a saved overlay that leaves nothing falls back to the first three visible metrics, so the plot is never empty.
- A save from the stacked menu leaves `view` and `overlay` as saved; a save from the overlay menu leaves `visible` as saved.
- The overlay cannot go past three through the menu, and cannot drop below one.
- The third axis does not clip its labels at the right edge on a 390 px wide screen.
- The readout, the crosshair, the zoom window and the map dot work in the overlay (the page tests the first two; the controller walks the rest).

---

### Task 1: `alignedRange` and `overlayOption`

**Files:**

- Create: `src/components/charts/overlay-option.ts`, `src/components/charts/overlay-option.test.ts`
- Modify: `src/components/charts/stream-panels.ts` (export the shared zoom and axis-pointer pieces and `PANEL_GAP`; `stackedOption` output unchanged)

**Interfaces:**

- Consumes: `Panel`, `orderPanels` from `stream-panels.ts`; `niceStep`, `AxisRange` from `src/lib/metrics/axis.ts`; `robustRange`-style percentile logic from `stream-metrics.ts` (`percentileRange`).
- Produces: `OVERLAY_INTERVALS = 4`; `alignedRange(lo: number, hi: number, intervals: number, pace?: boolean): AxisRange` where `(max - min) / interval` equals `intervals`; `overlayOption({ panels, overlay, palette, formatX, tooltip, plotHeight, touch? }): EChartsOption` with `panels: Panel[]`, `overlay: MetricKey[]`, `plotHeight: number` (the grid height in px).

- [ ] **Step 1: Write the failing tests** in `overlay-option.test.ts`, with running panels for `hr`, `pace` and `power` (series colors from `metric.color(palette)`).
  - "overlayOption gives each metric its own y axis in its own color": `yAxis` has length 3; `yAxis[1].position` and `yAxis[2].position` are `"right"`, `yAxis[0].position` is not; `yAxis[2].offset > 0`; each axis `axisLabel.color`, `axisLine.lineStyle.color` and `nameTextStyle.color` equal its metric's color; names are the metric labels.
  - "overlayOption gives every axis explicit min, max and interval, with the same number of intervals": each axis has numeric `min`, `max`, `interval`, and `(max - min) / interval` is close to 4 on all three.
  - "only the first axis draws grid lines": `splitLine.show` is true on axis 0 and false on 1 and 2.
  - "each axis covers its data": for hr values 120..160 the axis `min <= 120` and `max >= 160`; for pace 270..390 the same.
  - "alignedRange": `alignedRange(120, 160, 4)` has 4 intervals and covers 120..160; `alignedRange(270, 390, 4, true)` has an interval from the pace steps (5, 10, 15, 20, 30, 60 ...) and covers the data; `alignedRange(150, 150, 4)` (flat) has 4 intervals and contains 150.
  - "overlayOption draws one line per metric on its own axis": 3 `line` series with `yAxisIndex` 0, 1, 2 and `xAxisIndex` 0; one grid with `height === plotHeight`; one x axis.
  - "overlayOption draws at most three metrics, in the given order, and skips keys with no panel": `overlay` with four keys draws 3; order follows `overlay`; a key no panel has is ignored.
  - "overlayOption keeps touch settings": with `touch: true` the tooltip and inside zoom carry the same touch options as `stackedOption` (compare with `touchOptions()` from `chart-touch.ts`).
- [ ] **Step 2: Run** `npx vitest run src/components/charts/overlay-option.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement.** `alignedRange`: start from `niceStep(max(hi - lo, tiny), intervals, pace)`; `min = floor(lo / interval) * interval`, `max = min + intervals * interval`; while `max < hi`, take the next nice step (`niceStep(interval * intervals * 1.001, intervals, pace)`) and recompute. `overlayOption`: use `orderPanels(panels, overlay).slice(0, 3)`; range per axis from the 2nd to 98th percentile of the panel's values (`percentileRange`) through `alignedRange` (`pace` for the pace metric), falling back to `{ min: 0, max: 4, interval: 1 }` when a series has no values; one grid with `left: 56` and a right margin of 16 plus 56 for each right-hand axis; axis names above the plot (left axis name left-aligned, right axis names right-aligned); the third axis `offset: 56`. Extract from `stackedOption` the `dataZoom` array and the axis-pointer link into exported helpers in `stream-panels.ts` that both builders call; `stackedOption`'s output must stay identical (`stream-panels.test.ts` passes unchanged).
- [ ] **Step 4: Run** `npx vitest run src/components/charts` . Expected: PASS.
- [ ] **Step 5: Commit** "Add overlayOption: up to three metrics on one plot, each with its own colored y axis and the same grid."

### Task 2: overlay rules and patch-based saves

**Files:**

- Modify: `src/lib/charts/prefs.ts`, `src/lib/charts/prefs.test.ts`, `src/hooks/use-chart-prefs.ts`, `src/components/charts/metrics-menu.tsx` (call sites only), `src/app/(app)/activities/[id]/streams-chart.tsx` (only if the new types need it)

**Interfaces:**

- Produces: `toggleOverlay(overlay: MetricKey[], key: MetricKey): MetricKey[]`; `defaultOverlay(visible: MetricKey[]): MetricKey[]`; `prefsToSave(saved: SportChartPrefs | undefined, patch: Partial<SportChartPrefs>, recorded: MetricKey[], standard: MetricKey[]): SportChartPrefs`; `useChartPrefs(...).save(patch: Partial<SportChartPrefs>)`; `MetricsMenu` prop `onChange: (patch: Partial<SportChartPrefs>) => void`.

- [ ] **Step 1: Write the failing tests** in `prefs.test.ts`.
  - `toggleOverlay`: `(["hr","pace"], "power")` gives `["hr","pace","power"]`; at three, adding a fourth returns the list unchanged; removing one of two works; removing the last one returns the list unchanged.
  - `defaultOverlay(["pace","hr","power","cadence"])` gives `["pace","hr","power"]`; with two visible it gives those two.
  - `prefsToSave` with patches (replace the four existing tests by their patch form, same expectations): a `{ visible }` patch keeps unrecorded saved keys in place, drops hidden ones and appends new ones; with nothing saved it starts from the standard list; a `{ visible }` patch leaves `view`, `overlay` and `height` as saved (and as `stacked`, `[]`, `normal` when nothing is saved); an `{ overlay }` patch replaces the saved overlay and leaves `visible`, `view` and `height` as saved; a `{ view }` patch and a `{ height }` patch change only that field.
- [ ] **Step 2: Run** `npx vitest run src/lib/charts/prefs.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the three functions in `prefs.ts` (`toggleOverlay`: add at the end up to `MAX_OVERLAY_METRICS`, remove unless last). Change `useChartPrefs.save` to take the patch and call `prefsToSave(current[sport], patch, recordedList, standard)`. In `metrics-menu.tsx` make `onChange` take a patch: checkboxes send `{ visible: toggleMetric(...) }`, arrows `{ visible: moveMetric(...) }`, the height choice `{ height }`. Behavior of the stacked menu does not change.
- [ ] **Step 4: Run** `npx vitest run src/lib/charts` then `npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** "Save a chart choice as a patch, and add the overlay rules."

### Task 3: the menu in the overlay view

**Files:**

- Modify: `src/components/charts/metrics-menu.tsx`

**Interfaces:**

- Consumes: `toggleOverlay`, `moveMetric`, `metricRows`, `MAX_OVERLAY_METRICS`, `CHART_VIEWS` from `prefs.ts`. The `prefs` prop is the resolved choices with `visible` and `overlay` already falling back (the page does it), so the rules count what is on screen.

- [ ] **Step 1: Implement** a Stack and Overlay `ToggleGroup` (single, `aria-label="Chart view"`, items "Stack" and "Overlay") at the top of the popover; it sends `{ view }`. In the overlay view the rows come from `metricRows(prefs.overlay, recorded)`: the checkbox sends `{ overlay: toggleOverlay(prefs.overlay, key) }`, the arrows `{ overlay: moveMetric(prefs.overlay, key, direction) }`; the last overlay metric's checkbox is disabled; with three picked every unpicked checkbox is disabled; a muted line "Up to 3 metrics on one plot" shows in the overlay view. The height choice stays in both views. The focus rule for the arrows (opposite arrow when a row reaches an end) works in both views.
- [ ] **Step 2: Run** `npm run typecheck && npm run lint`. Expected: no errors. (No component tests exist; the controller's browser walk covers it.)
- [ ] **Step 3: Commit** "Add the Stack and Overlay choice and the overlay picker to the metrics menu."

### Task 4: draw the overlay from the saved view

**Files:**

- Modify: `src/app/(app)/activities/[id]/streams-chart.tsx`

**Interfaces:**

- Consumes: `overlayOption`, `defaultOverlay`, `prefs.view`.

- [ ] **Step 1: Implement.** `overlay = prefs.overlay.length ? prefs.overlay : defaultOverlay(visible)`, passed to the menu in `prefs={{ ...prefs, visible, overlay }}`. When `prefs.view === "overlay"` build the option with `overlayOption({ panels, overlay, palette, formatX, tooltip, plotHeight: 2 * panelHeight - PANEL_GAP, touch })` (the same tooltip as the stacked view); the chart height is `2 * panelHeight + ZOOM_BAND` (the top 24 px belong to the panel's own gap, as in the stacked view); the readout is built from `orderPanels(panels, overlay)`. The map cursor effect puts the tip at `24 + plotHeight / 2` in the overlay view. The skeleton keeps its height. The view switch keeps the zoom window (the frame restores it after an option change).
- [ ] **Step 2: Run** `npm run check`. Expected: PASS.
- [ ] **Step 3: Commit** "Draw the activity chart as an overlay when the saved view is overlay."
