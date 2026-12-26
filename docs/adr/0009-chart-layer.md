---
status: accepted
date: 2026-12-14
decision-makers: owner
---

# 0009: Chart layer and library

## Context and Problem

Charts are built page by page on ECharts 6.1 (Apache-2.0) through `components/charts/*-option.ts` builders and one `EChart` wrapper. The owner asked for a revamp: several y axes, synced panels, zoom, metrics that can be shown, hidden and reordered, and charts that work on a phone. The first idea was ApexCharts. Which library carries this, and what is the shape of the shared layer?

## Considered Options

All pages read 2026-12-14. `—` means not confirmed from a primary page; it counts neither for nor against.

| Need                 | ECharts 6.1                               | ApexCharts 8                                                        | uPlot                      | Chart.js              |
| -------------------- | ----------------------------------------- | ------------------------------------------------------------------- | -------------------------- | --------------------- |
| License              | Apache-2.0 [1]                            | Community under US$2M, else paid; OEM US$14,999/app/year [2][3]     | MIT [6]                    | MIT [7]               |
| Renderer             | canvas (default) or SVG [8]               | —                                                                   | canvas 2D [6]              | canvas [7]            |
| Several y axes       | `series.yAxisIndex` [4]                   | per-axis scale through `seriesName`; only zero baseline aligned [5] | yes [6]                    | —                     |
| Synced panels        | `echarts.connect`, `axisPointer.link` [4] | `chart.group` syncs tooltip, pan and zoom [5]                       | cursor sync only [6]       | —                     |
| Zoom and brush       | `datazoom` event [4]                      | `zoomed`, `selection` events [5]                                    | zoom with auto-rescale [6] | zoom is a plugin [7]  |
| Zone-colored line    | `visualMap` pieces on a series [4]        | two colors around one threshold [5]                                 | —                          | —                     |
| Tooltip from outside | `dispatchAction showTip` [4]              | no such method in the methods list [5]                              | —                          | —                     |
| Touch                | two-finger zoom in `dataZoom` inside [4]  | pinch, two-finger pan [5]                                           | external plugin [6]        | —                     |
| Risk                 | none new; already in the app              | license, watermark on Premium chart types [3]                       | no built-in pan, thin docs | plugins for the needs |

ApexCharts' zoom option `autoScaleYaxis` "doesn't work" with more than one y axis [5].

## Decision Outcome

Stay on ECharts 6. A change of library is out of scope for this epic. The license is the deciding risk: the ApexCharts Community page puts "a hosted product where users build, customize, or configure charts" under OEM "whatever your size" [2][3], and a metric picker is that.

**Chart layer.**

- One `ChartFrame` wrapper owns the card, zoom buttons, responsive height, full screen and theme. Pages render charts only through it.
- Panels are separate instances kept in sync with `echarts.connect`.
- Option builders are pure functions with unit tests. They take data and palette and return an option.

**Dual-axis rules.** Stacked panels are the default. The overlay is a separate view, only to show how metrics relate, not to read values.

- At most three series on one plot.
- Each y axis is colored like its series.
- Grid lines are aligned across axes (same `splitNumber`).

**Saved preferences** (settings table, one key per sport): `{ view: "stacked" | "overlay", metrics: MetricKey[], overlay: MetricKey[], height: "compact" | "normal" | "tall" }`. `metrics` lists the visible metrics in display order, `overlay` holds up to three. Heights are 135, 180 and 240 px per panel. The settings table is already the key/value store behind `queries/settings.ts`, so this needs no migration.

**Phone floor.** No panel is shorter than 135 px (99 px of plot) at 390 px wide. The previous 76 px plot was judged too flat to read pace and heart rate, and `stream-panels.ts` fixed 99 px as the accepted size. Presets never go below it.

## Consequences

- The zone-colored heart rate line needs `visualMap` pieces on a line series. Its docs do not say so for lines, so the issue that builds it proves it in a unit test first, and falls back to one series per zone.
- Range selection can use `dataZoom` or `brush`. The brush docs were not read, so that issue chooses.
- One-finger scrubbing without blocking page scroll is not documented. The touch issue tests it on a 390 px viewport.
- GoldenCheetah, Endurain, FitTrackee and Dreeve use GPL or AGPL. They are read for ideas, no code is copied.

## More Information

Sources, all read 2026-12-14:

1. https://github.com/apache/echarts/blob/master/LICENSE
2. https://apexcharts.com/license/community/ and https://apexcharts.com/license/oem/
3. https://apexcharts.com/blog/new-licencing-model/ (dated 2025-06-26) and https://apexcharts.com/license/commercial/
4. https://echarts.apache.org/en/llms-documents/ : `api-parts/api.action.md`, `api.echarts.md`, `api.events.md`, `option-parts/option.axisPointer.md`, `option.series-line.md`, `option.visualMap-piecewise.md`, `option.dataZoom-inside.md`, `option.calendar.md`
5. https://apexcharts.com/docs/ : `options/plotoptions/line/`, `methods/`, `options/yaxis/`, `options/chart/events/`, `options/chart/zoom/`, `mobile-gestures/`
6. https://github.com/leeoniya/uPlot
7. https://www.chartjs.org/docs/latest/ and https://www.chartjs.org/chartjs-plugin-zoom/latest/
8. https://echarts.apache.org/handbook/en/best-practices/canvas-vs-svg
