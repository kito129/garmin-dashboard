# Metrics menu for the activity chart (#113)

Approved by the owner on 2026-12-14. Part of the chart revamp epic (#108), built on the frame (#110) and the saved preferences (#112).

## Intent

The owner wants to choose which metrics the activity Data chart shows, in which order, and how tall the panels are, and to find the same choices on the next visit. The choices belong to a sport, so every run follows the same layout.

## Goals and non-goals

- Goal: a metrics menu in the chart toolbar with a checkbox and up and down buttons per metric and a height choice; panels that follow it; the choice saved per sport through `useChartPrefs`.
- Goal: hiding a panel keeps the zoom window, the crosshair, the readout and the dot on the route map.
- Non-goals: the overlay view (#114); other pages; drag-and-drop reordering.
- Anti-goal: a way to end up with no way back, such as every metric hidden or a hidden menu.

## Approaches

1. **`stackedOption` filters and orders the panels from a `visible` list (chosen).** The issue's first test asks for it. The frame already puts the zoom window back after each option change, so nothing else has to know.
2. The page filters the panels before calling `stackedOption`. It splits one decision across two files, and the issue's test would not cover it.
3. Hide a panel inside ECharts by switching a grid off. The axis pointer links and the grid offsets still count it, so the layout breaks.

## Design

- `stream-panels.ts`: `orderPanels(panels, visible?)` returns the panels in the `visible` order and drops the rest; without a list it returns all of them. `stackedOption` takes `visible` and uses it. `/compare` passes nothing.
- `lib/charts/prefs.ts`: `toggleMetric`, `moveMetric` and `metricRows`, pure and tested. A visible metric is removed unless it is the last one; a hidden one is added at the end. A move works only among the visible metrics. The rows are the visible metrics in saved order, then the hidden ones in the standard order.
- `use-chart-prefs.ts`: `save` writes the new value into the query cache at once and puts the old one back if the request fails, so the panels change without waiting for the server.
- `metrics-menu.tsx`: a popover on a toolbar button. A checkbox and up and down buttons per row, and a Normal or Tall choice. The checkbox of the last visible metric is disabled. The compact preset is not offered, because it hides the toolbar's zoom buttons; the menu button still shows on it, so a saved compact can be changed.
- `chart-frame.tsx`: a `menu` slot, rendered first in the toolbar and also on the compact preset.
- `streams-chart.tsx`: reads `useChartPrefs(sport, recordedKeys)`, shows the chart after the preferences are read, draws the panels in the saved order, builds the readout from the same panels, and passes the saved height as the preset. A saved list that leaves nothing visible is treated as every recorded metric.

## Left to the builder

Icons and wording of the menu, its width on a phone, and the skeleton height while the preferences load.
