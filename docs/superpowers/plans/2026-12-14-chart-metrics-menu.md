# Metrics menu for the activity chart Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the owner show, hide and reorder the activity chart's metrics and pick a taller panel height, saved per sport.

**Architecture:** `stackedOption` filters and orders panels from a `visible` list. Pure helpers in `lib/charts/prefs.ts` carry the menu's rules. `useChartPrefs` saves optimistically. A `MetricsMenu` popover sits in a new `ChartFrame` slot, and `StreamsChart` reads the saved choices.

**Tech Stack:** Next 16, React 19, ECharts 6.1 through `echarts-for-react`, TanStack Query, shadcn `Popover`, `Checkbox`, `ToggleGroup`, `Button`, lucide-react, vitest (node, no component tests).

**Spec:** `docs/superpowers/specs/2026-12-14-chart-metrics-menu-design.md` (issue #113; saved choices from #112, frame from #110).

## Global Constraints

- Heights offered in the menu: `normal` and `tall` (saved as `HeightPreset`). Panel heights come from `chartHeight` and are not changed here.
- Preferences shape is `SportChartPrefs` from `src/lib/charts/prefs.ts`: `{ view, visible, overlay, height }`. This issue never changes `view` or `overlay`; it keeps them as saved.
- `EChart` keeps `notMerge`; `/compare` and every other page are not touched, and `stackedOption` without `visible` behaves as before.
- Colors come from the palette; no hex or Tailwind palette classes for data colors. Use the existing shadcn components.
- Tests are `*.test.ts` in the node environment. No component test setup.
- No ADR numbers in code or comments. Plain-sentence commits; `npm run check && git commit` each time; branch `feat/113-chart-metrics-menu`.

## Review Focus

- Hiding or reordering a panel while zoomed keeps the zoom window, and the map highlight follows (the frame restores the window after each option change).
- The last visible metric cannot be unticked, and a saved list that leaves nothing visible shows every recorded metric, so the menu never disappears.
- A saved metric the activity did not record is skipped, and a newly recorded metric stays hidden until ticked.
- Up and down move only among visible metrics: the first cannot go up, the last cannot go down, hidden rows have no arrows.
- The readout under the chart lists the visible metrics in the same order, and a hover index survives a panel change.
- The menu button shows on the compact preset; a failed save puts the previous choice back.

---

### Task 1: `orderPanels` and `visible` in `stackedOption`

**Files:**

- Modify: `src/components/charts/stream-panels.ts`, `src/components/charts/stream-panels.test.ts`

**Interfaces:**

- Produces: `orderPanels(panels: Panel[], visible?: MetricKey[]): Panel[]`; `stackedOption({ …, visible?: MetricKey[] })`.

- [ ] **Step 1: Write the failing tests** in `stream-panels.test.ts`. "stackedOption leaves out hidden metrics and follows the saved order": panels for `hr`, `pace`, `cadence` and `visible: ["hr", "pace"]` give `option.grid` of length 2 and `option.yAxis[0].name === "Heart rate"`. Also: `visible: ["pace", "hr"]` puts Pace first and gives each panel its own grid offset; `orderPanels(panels)` with no list returns all three in their order; a key in `visible` that no panel has is ignored.
- [ ] **Step 2: Run** `npx vitest run src/components/charts/stream-panels.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `orderPanels` (map `visible` to panels by `metric.key`, skip missing) and apply it at the top of `stackedOption`, so grids, axes, zoom indexes and series all use the ordered list. Export `orderPanels` for the page's readout.
- [ ] **Step 4: Run** the file again. Expected: PASS.
- [ ] **Step 5: Commit** "Let stackedOption draw only the visible metrics, in the saved order."

### Task 2: menu rules in `prefs.ts`

**Files:**

- Modify: `src/lib/charts/prefs.ts`, `src/lib/charts/prefs.test.ts`

**Interfaces:**

- Produces: `toggleMetric(visible: MetricKey[], key: MetricKey): MetricKey[]`, `moveMetric(visible: MetricKey[], key: MetricKey, direction: "up" | "down"): MetricKey[]`, `metricRows(visible: MetricKey[], recorded: MetricKey[]): { key: MetricKey; visible: boolean }[]`.

- [ ] **Step 1: Write the failing tests.** `toggleMetric(["hr","pace"], "hr")` gives `["pace"]`; on `["hr"]` it returns `["hr"]` (the last one stays); on `["hr"]` with `"pace"` it gives `["hr","pace"]` (added at the end). `moveMetric(["pace","hr","power"], "hr", "up")` gives `["hr","pace","power"]`; the first going up and the last going down return the list unchanged; a key not in the list returns it unchanged. `metricRows(["hr","pace"], ["pace","hr","power","cadence"])` gives hr and pace visible in that order, then power and cadence hidden in recorded order; a visible key that is not recorded is left out.
- [ ] **Step 2: Run** `npx vitest run src/lib/charts/prefs.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the three functions. Return new arrays; never change the input.
- [ ] **Step 4: Run** the file again. Expected: PASS.
- [ ] **Step 5: Commit** "Add the rules the chart metrics menu follows: toggle, move and list the rows."

### Task 3: optimistic save in `useChartPrefs`

**Files:**

- Modify: `src/hooks/use-chart-prefs.ts`

**Interfaces:**

- Consumes: `settingKeys`, `settingQuery`, `useSaveSetting` from `src/hooks/use-settings.ts`; `prefsFromSetting`.
- Produces: `save(next: SportChartPrefs)` that writes `{ ...all, [sport]: next }` into the query cache before the request and restores the previous value on error.

- [ ] **Step 1: Implement** with `useQueryClient`: take the previous cached value, `setQueryData` the new one, then `mutate` with `onError` putting the previous value back. The mutation's own `onSuccess` still caches the server's stored value. No unit test (a hook; the repo has no component tests); the check is Task 5's walk.
- [ ] **Step 2: Run** `npm run typecheck` and `npx eslint src/hooks/use-chart-prefs.ts`. Expected: clean.
- [ ] **Step 3: Commit** "Show a saved chart choice at once and put the old one back if the save fails."

### Task 4: `MetricsMenu` and the frame slot

**Files:**

- Create: `src/components/charts/metrics-menu.tsx`
- Modify: `src/components/charts/chart-frame.tsx`

**Interfaces:**

- Consumes: `metricRows`, `toggleMetric`, `moveMetric`, `SportChartPrefs` from `lib/charts/prefs`.
- Produces: `MetricsMenu({ metrics, prefs, onChange }: { metrics: { key: MetricKey; label: string }[]; prefs: SportChartPrefs; onChange: (next: SportChartPrefs) => void })`, where `metrics` are the recorded metrics in the standard order; `ChartFrame` gains `menu?: ReactNode`.

- [ ] **Step 1: Implement `MetricsMenu`.** A `Popover` on an outline `icon-xs` button (lucide `SlidersHorizontal`, aria-label "Chart metrics"). One row per `metricRows` entry: a `Checkbox` with the label (disabled when it is the only visible one), and for visible rows an up and a down `icon-xs` button (aria-labels "Move <label> up" and "Move <label> down", disabled at the ends). Below, a `ToggleGroup` "Panel height" with Normal and Tall bound to `prefs.height` (no item selected when it is `compact`). Every action calls `onChange({ ...prefs, … })`.
- [ ] **Step 2: Add the `menu` slot** to `ChartFrame`: render it first in the toolbar row. The toolbar row shows when `preset !== "compact"` or a `menu` is given; the zoom and full screen buttons keep their existing conditions.
- [ ] **Step 3: Run** `npm run typecheck` and `npx eslint` on both files. Expected: clean.
- [ ] **Step 4: Commit** "Add the chart metrics menu and a slot for it in the chart frame."

### Task 5: wire `StreamsChart`

**Files:**

- Modify: `src/app/(app)/activities/[id]/streams-chart.tsx`

**Interfaces:**

- Consumes: `useChartPrefs`, `orderPanels`, `MetricsMenu`, `stackedOption({ visible })`.

- [ ] **Step 1: Implement.** Compute the recorded metric keys; call `useChartPrefs(sport, keys)`. Visible keys are `prefs.visible`, or every recorded key when that is empty. Pass `visible` to `stackedOption`; build the readout cells from `orderPanels(panels, visible)`. The `preset` for the frame and `usePanelHeight` is `prefs.height`, replacing the `preset` prop's default; the chart's height uses the number of visible panels. While `isPending` is true, render a `Skeleton` of the normal height instead of the chart (after all hooks). Pass `<MetricsMenu …/>` as the frame's `menu`, with `onChange={save}`.
- [ ] **Step 2: Run** `npm run check`. Expected: PASS.
- [ ] **Step 3: Walk it** with `run-prod-copy` on a run: hide cadence while zoomed, reorder two metrics, pick Tall, reload and see the same panels, hover a panel and see the map dot, open `/compare`. Record what was seen.
- [ ] **Step 4: Commit** "Draw the activity chart from the saved metrics, order and height, with a menu to change them."
