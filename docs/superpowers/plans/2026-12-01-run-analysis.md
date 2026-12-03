# Run Analysis Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Deliver in tranches with the `tranche-step` skill and stop after each one.

**Goal:** Move the owner's Excel running report into the app. This adds a runs-only `/analysis` page with a free X/Y explorer and the standard metrics that activity summaries allow, plus a "Progress" tab in the plan that shows whether the key metrics are improving.

**Architecture:**

- **Server:** every number is computed server-side, by pure functions in a new server-only folder `src/lib/analysis/*` on top of shared primitives in `src/lib/metrics/stats.ts` and `series.ts`.
- **API:** three routes return flat JSON typed in `src/lib/contract/analysis.ts`: `GET /api/analysis`, `GET /api/analysis/scatter` and `GET /api/plans/[id]/progress`.
- **Browser:** it only formats and draws, through pure ECharts option builders.
- **FastAPI seam:** `src/lib/analysis`, `src/lib/queries/analysis.ts` and the three routes are what moves to Python. The contract and the UI stay. ESLint stops client code from importing `@/lib/analysis`.

**Tech Stack:** Next.js 16 route handlers, Drizzle/SQLite (`json_extract` on `activities.raw`), zod query params, TanStack Query, ECharts, vitest.

**Spec:** the owner's request of 2026-12-01 (Excel screenshots) and their answers:

- A new `/analysis` page that gives the full running picture. Monthly and weekday counts are repeated here for runs, and Trends stays as it is.
- The Excel charts, plus the standards that summaries allow: EF, long-run progression, weekly intensity distribution, CTL ramp rate and weekly VDOT.
- A road/trail filter.
- A filter for short runs (added 2026-12-02): runs under 2 km, such as warm-ups, are left out of every count. It is on by default and the user can turn it off.
- A compact plan "Progress" tab with four metric groups:
  - volume: km per week and the long run;
  - aerobic efficiency: EF;
  - average pace and HR;
  - VDOT. The goal-time prediction already lives in `GoalComparison` and is not repeated.
- Stream-based charts are out of scope: pace at a fixed HR from samples, Pa:HR decoupling, and the mean-max curve.

## Global Constraints

- **Branch and commits:**
  - Work on branch `feat/run-analysis`, cut from `main`. Do not create a worktree.
  - Before each commit, run `git branch --show-current` and stop if the branch is wrong.
  - Commit with `npm run check && git commit …`, then run `git status` and look for untracked files.
- **Runs and the run filter:**
  - Runs are `sport = "running"`.
  - `RUN_FILTERS = ["all", "road", "trail"] as const`. `trail` is `typeKey = "trail_running"`; `road` is every other run.
- **Wire units** are SI: m, s, m/s, bpm, W, with dates as `YYYY-MM-DD`. Two exceptions:
  - pace fields are seconds per km;
  - fields named `*Km` are km.

  The browser formats values with `src/lib/metrics/units.ts`.

- **Statistics** use numpy and Excel definitions, so a Python port matches. Write the definition in a comment on each function.
  - `quantile`: linear interpolation (numpy default, `PERCENTILE.INC`).
  - `stdev`: sample n−1 (`ddof=1`, `STDEV.S`).
  - `linearFit`: least squares (`polyfit(x, y, 1)`) plus r².
- **Pace and EF:**
  - Pace is `paceSeconds(mps)` from `units.ts`, which gives null at or below 0.1 m/s.
  - `ef = (gapMps ?? avgSpeedMps) * 60 / avgHr` (m/min per bpm). It is computed only when `movingS >= 1200` and `avgHr` is set, and is null otherwise.
- **Colors:** use `ChartPalette` keys (`metric.hr`, `metric.speed`, `series`, `intensity`, `training`, `status`, `muted`). Never write a hex or a Tailwind palette class.
- **Imports:** client code imports `@/lib/contract/analysis` and `@/components/analysis/*`, never `@/lib/analysis/*`.
- **Language:** UI copy is in English. Prose follows `unslop`.

## Review Focus

1. **Zero runs.** A range with no runs, for example trail over 3 months, returns empty arrays and null stats. It never produces NaN or a 500, and each card shows "No runs in this range".
2. **Missing fields.** A run without a field is skipped for that field only. Examples: a GPX import without HR, a treadmill run without GAP, an old watch without running dynamics. `linearFit` with fewer than 2 distinct x values returns null.
3. **Partial periods.** The current month and year are partial. Month curves stop at `to`. Goal progress compares against the share of the year elapsed. The goal, yearly totals and month curves ignore the range filter.
4. **Plan timing.** A plan that has not started shows "–" for every "now" value, with no error. A plan younger than 4 weeks compares against the weeks it has so far.
5. **Stale caches.** Saving the yearly goal refreshes `/analysis`, and `invalidatePlanning` refreshes the Progress tab.

---

## File structure

| File                                                                                                 | Responsibility                                                                         |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `src/lib/metrics/stats.ts`, `series.ts` (modify)                                                     | `stdev`, `quantile`, `linearFit`, `histogram`; `trailingMean`, `cumulative`            |
| `src/lib/contract/analysis.ts`                                                                       | wire types, `RUN_FILTERS`, `RUN_FIELD_META`, `RUN_FIELD_KEYS`                          |
| `src/lib/queries/analysis.ts`                                                                        | `runRows`, `runAnalysis`, `scatterAnalysis`, `planProgress`                            |
| `src/lib/analysis/runs.ts`                                                                           | `withDerived`: per-run pace, best pace, GAP, EF, rest days, epoch day                  |
| `src/lib/analysis/volume.ts`                                                                         | months, month curves, run bars, years, goal                                            |
| `src/lib/analysis/scatter.ts`                                                                        | `scatterData`                                                                          |
| `src/lib/analysis/distribution.ts`                                                                   | histogram, percentiles, rest days, stats table                                         |
| `src/lib/analysis/standards.ts`                                                                      | long runs, intensity by week, ramp                                                     |
| `src/lib/analysis/vdot-history.ts`                                                                   | weekly VDOT                                                                            |
| `src/lib/analysis/plan-progress.ts`                                                                  | KPI start vs now                                                                       |
| `src/app/api/analysis/route.ts`, `analysis/scatter/route.ts`, `plans/[id]/progress/route.ts`         | routes                                                                                 |
| `src/hooks/use-analysis.ts`                                                                          | `analysisKeys`, `analysisQuery`, `scatterQuery`; `planProgressQuery` in `use-plans.ts` |
| `src/components/charts/bars-line-option.ts`, `month-curves-option.ts`, `scatter-option.ts` (+ tests) | option builders                                                                        |
| `src/components/analysis/*`                                                                          | cards, tabs, stats table, goal card                                                    |
| `src/app/(app)/analysis/page.tsx`, `analysis-view.tsx`                                               | page                                                                                   |
| `src/components/plan/progress-tab.tsx`                                                               | plan tab                                                                               |

`RunAnalysis` (the `/api/analysis` response) gains one field per tranche: `volume` in T1, `distribution` and `stats` in T3, `standards` in T4.

---

## Tranche 1: Volume tab

### Task 1.0: Branch and plan file

- [ ] Check that `fix/deps-security` (the starting branch, owned by another session) is clean and pushed: `git status` is clean, and `git log origin/fix/deps-security..fix/deps-security` is empty. If it is not, stop and ask the owner before switching.
- [ ] `git switch main && git switch -c feat/run-analysis`
- [ ] Copy this plan to `docs/superpowers/plans/2026-12-01-run-analysis.md`.
- [ ] Add one line to CLAUDE.md under "Data access": `src/lib/analysis/*` is server-only run analysis, the first part to port to the backend, and ESLint blocks client imports of it.
- [ ] Commit "Plan the run analysis page".

### Task 1.1: Trailing mean and cumulative sum

**Files:** modify `src/lib/metrics/series.ts` and `series.test.ts`.

**Produces:**

- `trailingMean(values: (number|null)[], window: number): (number|null)[]`
  - Returns the mean of the last `window` non-null values up to index i, and null before the first value.
  - A comment explains why it sits next to the centred `rollingMean`: the Excel moving averages are trailing.
- `cumulative(values: (number|null)[]): number[]`. A null adds 0.

- [ ] Write the failing tests:
  - `trailingMean([1,null,3,5], 2)` → `[1,1,2,4]`
  - `trailingMean([null,2], 3)` → `[null,2]`
  - `cumulative([1,null,2])` → `[1,1,3]`
- [ ] Run `npx vitest run src/lib/metrics/series.test.ts` and see it FAIL.
- [ ] Implement.
- [ ] Run the tests again and see them PASS.
- [ ] Commit "Add a trailing mean and a cumulative sum".

### Task 1.2: Run rows and the boundary

**Files:**

- Create `src/lib/contract/analysis.ts` and `src/lib/queries/analysis.ts`, plus `analysis.test.ts`.
- Modify `src/lib/queries/training.ts` to export `parseZones`.
- Modify `eslint.config.mjs` to add `analysis` to the restricted-module group in the regex.

**Produces:**

- `RUN_FILTERS`, `type RunFilter`, and `type AnalysisParams = { from?: string; to: string; run: RunFilter }`.
- `type RawRun = { id; name; startLocal; sport: Sport; typeKey; distanceM; movingS; durationS; avgSpeedMps; maxSpeedMps; gapMps; avgHr; maxHr; avgCadence; maxCadence; elevGainM; elevLossM; avgPowerW; maxPowerW; strideM; verticalRatio; verticalOscillationCm; gctMs; steps; bodyBatteryDelta; trainingLoad; zoneS: number[] | null }`. Every numeric field is `number | null`.
- `runRows(db?: Db): RawRun[]` returns every run, oldest first, over the whole history.
  - The pure functions apply both filters: `filterRuns(rows, run)` in `src/lib/analysis/runs.ts` handles the run type, and each function applies the range itself.
  - The goal and the yearly totals always count every run, whatever the run filter and range, as in the sheet.
  - The month curves follow the run filter but ignore the range (Review Focus 3).
  - Raw fields come from `json_extract`:
    - `maxRunningCadenceInStepsPerMinute`, `maxPower`, `avgVerticalRatio`, `avgVerticalOscillation`, `avgGroundContactTime`, `steps`, `avgGradeAdjustedSpeed`;
    - `avgStrideLength`, divided by 100 to get metres;
    - `differenceBodyBattery`, which is not in the DTO type but is present on runs;
    - `hrTimeInZone_1..5`, read through `parseZones`.

- [ ] Write the failing test in `src/lib/queries/analysis.test.ts`, following the `createDb(":memory:")` + `seed()` pattern of `trends.test.ts`. Seed a road run, a trail run and a ride.
  - `runRows()` returns the 2 runs, oldest first, and not the ride.
  - `filterRuns(rows, "trail")` returns only the trail run. Write this test in `src/lib/analysis/runs.test.ts`.
  - `avgStrideLength: 112` reads as `strideM` 1.12.
- [ ] Run it and see it FAIL.
- [ ] Implement.
- [ ] Run it and see it PASS, then run `npm run lint`.
- [ ] Commit "Read run rows for analysis and keep the analysis code server-only".

### Task 1.3: Volume data and `GET /api/analysis`

**Files:**

- Create `src/lib/analysis/volume.ts` and `volume.test.ts`, plus `src/app/api/analysis/route.ts`.
- Add `runAnalysis` to `queries/analysis.ts`.
- Add the setting to `src/lib/contract/settings.ts`.

**Consumes:** `volumeByPeriod`, `countByMonth` and `countByWeekday` from `metrics/load.ts`, and `trailingMean` and `cumulative` from 1.1.

**Produces:**

- `type RunMonths = { months: string[]; km: number[]; kmTrend: (number|null)[]; count: number[]; countTrend: (number|null)[]; partial: boolean[] }`
  - Months run from `from` to `to`.
  - `km` comes from `volumeByPeriod(inRange, "month", "distance", from, to).bySport.get("running") ?? zeros`.
  - Each trend is `trailingMean(_, 3)`.
  - `partial` comes from `countByMonth`.
- `type MonthCurve = { month: string; km: (number|null)[] }`, with 31 cumulative values. A value is null past the month's last day and past `to`.
- `monthCurves(runs: RawRun[], to: string): { curves: MonthCurve[]; average: (number|null)[] }`
  - It covers the 12 months ending at `to`, ignoring the range.
  - `average[d]` is the mean over the curves that have a value at day d.
- `type RunBars = { dates: string[]; ids: number[]; km: number[]; kmTrend: (number|null)[]; cumulativeKm: number[] }`. `kmTrend` is `trailingMean(_, 10)`. It covers the runs in the range.
- `type YearTotal = { year: number; km: number; count: number; avgKm: number }`, over the whole history.
- `type GoalProgress = { year; goalKm; km; share; expectedShare; projectedKm }`, for `to`'s year.
  - `expectedShare = dayOfYear(to) / daysInYear`, counting the day of `to`.
  - `projectedKm = km / expectedShare`.
- `type RunVolume = { months: RunMonths; curves: {…}; runs: RunBars; weekdays: number[]; years: YearTotal[]; goal: GoalProgress | null }`
- `volumeData(all: RawRun[], p: { run: RunFilter; from: string; to: string; goalKm: number | null }): RunVolume`. `years` and `goal` use `all`; everything else uses `filterRuns(all, p.run)`.
- `type RunAnalysis = { from: string; to: string; count: number; volume: RunVolume }`
- `runAnalysis(params: AnalysisParams, db?): RunAnalysis`
  - The default `from` is `rangeStart("all", runs, to)` from `metrics/range.ts`.
  - "In range" means `startLocal` from `from` to `` `${to} 23:59:59` ``.
  - It reads `getSetting("training.yearlyKm")`.
- The setting: `"training.yearlyKm": z.object({ km: z.number().positive().max(20000) })`
- `GET /api/analysis?from&to&run` validates `from: DATE.optional()`, `to: DATE` and `run: z.enum(RUN_FILTERS)`.

- [ ] Write the failing tests in `volume.test.ts`:
  - Runs of 5 and 10 km in January and none in February give `km` `[15, 0]` and `kmTrend` `[15, 7.5]`.
  - A 5 km run on the 3rd of a month gives a curve of `0` on days 1–2 and `5` from day 3. February's days 29–31 are null.
  - A goal of 800 km with 400 km done at 2026-07-02 gives `share` 0.5 and `expectedShare` exactly 183/365.
  - With `from` set 3 months back, `years` and `goal.km` still count runs before `from`.
  - With `run: "trail"`, `goal.km` still counts road runs, while `months.km` counts only trail.
  - Zero runs give `km` all 0, `years` `[]`, `goal.km` 0 and `runs.dates` `[]`.
- [ ] Run them and see them FAIL.
- [ ] Implement.
- [ ] Run them and see them PASS.
- [ ] Commit "Compute run volume, month curves and the yearly goal".

### Task 1.4: Page shell and Volume tab

**Files:**

- Create:
  - `src/app/(app)/analysis/page.tsx` and `analysis-view.tsx`
  - `src/hooks/use-analysis.ts`
  - `src/components/charts/bars-line-option.ts` and `month-curves-option.ts`, with tests
  - `src/components/analysis/volume-tab.tsx` and `goal-card.tsx`
- Modify `src/components/app-sidebar.tsx`: add a `NAV` entry "Analysis" after Trends, with the lucide icon `ChartScatter`.

**Produces:**

- `analysisKeys = { all: ["activities", "analysis"] as const }`. It sits under "activities" for the same reason as `trendsKeys`: a note or padel save refreshes every activity query.
- `analysisQuery(params)`, and later `scatterQuery(params & { x; ys })`.
- `barsLineOption({ labels: string[]; bars: { name; values: (number|null)[]; color: string; muted?: boolean[] }; lines?: { name; values: (number|null)[]; color: string; axis?: 0 | 1; dashed?: boolean }[]; format: (v: number) => string; format2?: (v: number) => string; palette: ChartPalette }): EChartsOption`
  - It adds a second y axis only when a line has `axis: 1`.
  - Later tasks reuse it for histograms, percentiles, rest days and long runs.
- `monthCurvesOption({ curves; average; palette }): EChartsOption`
  - Curves are colored on a ramp from `palette.muted` (oldest) to `palette.series[0]` (current month).
  - `average` is a thick dashed line in `palette.training.fitness`.
- The page:
  - Filters are kept in `useLocalStorage`: `analysis.range` (from `RANGES`, default "12"), `analysis.run` (default "all") and `analysis.tab` (default "volume").
  - It uses `RangeSelect` and a road/trail select.
  - It shows only the tabs that exist so far.
- The Volume tab shows:
  - monthly km with a trend line, and monthly count with a trend line, both via `barsLineOption`, muting partial months;
  - the month curves;
  - per-run km bars, with a trend line and cumulative km on the right axis;
  - weekdays, using `CountBarChart` with `WEEKDAY_NAMES` labels;
  - the goal card.
- The goal card:
  - It has an inline km input and saves with `useSaveSetting("training.yearlyKm")`.
  - On success it runs `qc.invalidateQueries({ queryKey: analysisKeys.all })` (Review Focus 5).
  - It shows km against the goal, the expected share and the projection.

- [ ] Write the failing tests:
  - `bars-line-option.test.ts`: a line on axis 1 gives 2 y axes and `yAxisIndex: 1`; no lines gives 1 y axis.
  - `month-curves-option.test.ts`: the current month's color is `palette.series[0]`, the average is dashed, and there are `curves.length + 1` series.
- [ ] Run them and see them FAIL.
- [ ] Implement.
- [ ] Run them and see them PASS.
- [ ] Build the page and the tab, then run `npm run check`.
- [ ] Commit "Add the analysis page with the volume tab".

**T1 verification:**

- `npm run check` and `npm run build` exit 0.
- Run `run-prod-copy` and open `/analysis`:
  - Under "All time", Oct 2025 is about 100 km and Dec 2025 about 96 km, matching the sheet. The default range "12" starts after Oct 2025.
  - Trail with range 3 shows the empty states.
  - A goal of 800 km updates the card without a reload.

---

**T1 status (2026-12-02): done.**

- Commits: `78dc42f` (plan), `cb95bae`, `95cb91f`, `7b55d7f`, `1f27e76`, and `b3cc2b0`, which fixes the final review (trends look back before `from`; tooltips name the month).
- Checks: 740 tests; `npm run check` and `npm run build` green.
- Checked on the prod copy (snapshot of 2026-12-01, all time):
  - 8 of 11 months match the sheet to the decimal. Dec 2025 has +4.2 km (a treadmill run and a 1 km run the sheet leaves out), Mar 2026 +1.15 km (a warm-up run) and Apr 2026 −5.5 km.
  - Trail over 3 months is empty, with no error.
  - The 800 km goal saved through the API counts every run under the trail filter.
  - `/analysis` renders (200), and a bad filter answers 400.
- Not checked in a browser: the charts, the tooltips and the goal card's save and refresh.

## Tranche 2: Explorer and Pace & HR

### Task 2.0: Short-run filter

The owner asked for this on 2026-12-02, after the T1 comparison with the sheet: warm-up runs of about 1 km were counted.

**Files:**

- Modify `src/lib/contract/analysis.ts`, `src/lib/analysis/runs.ts` (and its test), `src/lib/queries/analysis.ts` (and its test), `src/app/api/analysis/route.ts`, `src/hooks/use-analysis.ts` and `src/app/(app)/analysis/analysis-view.tsx`.

**Produces:**

- `SHORT_RUN_M = 2000` in the contract.
- `AnalysisParams` gains `excludeShort: boolean`.
- `dropShort(rows: RawRun[]): RawRun[]` in `runs.ts`.
  - It drops a run when `distanceM !== null && distanceM < SHORT_RUN_M`.
  - A run without a distance stays, because its length is unknown.
- `runAnalysis` applies `dropShort` first, when `excludeShort` is set, before `volumeData`. So the goal and the yearly totals also leave short runs out. Later tasks apply it the same way, before `withDerived`, so `restDays` skips warm-ups.
- The route reads `excludeShort` as `z.enum(["true", "false"]).default("true").transform((v) => v === "true")`.
- The page:
  - It shows a switch, "Hide runs under 2 km", kept in `useLocalStorage("analysis.excludeShort", true)`.
  - It passes the value in `analysisQuery`. The query key includes the value, and the request sends it.

- [ ] Write the failing tests:
  - `dropShort` keeps 2.0 km and a null distance, and drops 1.06 km.
  - `runAnalysis` with a 1 km run and a 10 km run: with `excludeShort: true`, `count` is 1 and `goal.km` is 10; with `false`, `count` is 2.
- [ ] Run them and see them FAIL.
- [ ] Implement.
- [ ] Run them and see them PASS, then run `npm run check`.
- [ ] Commit "Leave runs under 2 km out of the analysis unless the user includes them".

### Task 2.1: Linear fit, derived fields and scatter

**Files:**

- Modify `src/lib/metrics/stats.ts` and `stats.test.ts`.
- Create `src/lib/analysis/runs.ts` and `scatter.ts`, with tests, plus `src/app/api/analysis/scatter/route.ts`.
- Extend the contract.

**Produces:**

- `type LinearFit = { slope: number; intercept: number; r2: number }` and `linearFit(points: [number, number][]): LinearFit | null`. It returns null with fewer than 2 distinct x values.
- `type RunRow = RawRun & { day: number; paceS: number|null; bestPaceS: number|null; gapS: number|null; ef: number|null; restDays: number|null }`
  - `day` is the epoch day of `startLocal`.
  - `restDays` is measured against the previous run in the list.
  - `withDerived(runs: RawRun[]): RunRow[]` computes these once, server-side, so the fields are plain columns (DataFrame-friendly).
- `RUN_FIELD_META: Record<RunFieldKey, { label: string; kind: "date" | "km" | "duration" | "pace" | "hr" | "number" | "percent" }>`, in the contract.
  - Each key is a `RunRow` column: `day`, `distanceM`, `movingS`, `paceS`, `bestPaceS`, `gapS`, `avgHr`, `maxHr`, `avgCadence`, `maxCadence`, `elevGainM`, `elevLossM`, `avgPowerW`, `maxPowerW`, `strideM`, `verticalRatio`, `verticalOscillationCm`, `gctMs`, `steps`, `bodyBatteryDelta`, `trainingLoad`, `ef`, `restDays`.
  - `RUN_FIELD_KEYS` is the matching const tuple.
- `type ScatterSeries = { field: RunFieldKey; points: [x: number, y: number, id: number][]; fit: LinearFit | null; trend: [number, number][] | null }`
- `type ScatterData = { x: RunFieldKey; series: ScatterSeries[]; runs: Record<number, { date: string; name: string | null }> }`. The tooltip uses `runs`.
- `scatterData(rows: RunRow[], x: RunFieldKey, ys: RunFieldKey[]): ScatterData`
  - A run is skipped per series when it lacks x or y.
  - `trend` is `trailingMean` over 10 points, and only when `x === "day"`.
- `scatterAnalysis(params: AnalysisParams & { x: RunFieldKey; ys: RunFieldKey[] }, db?): ScatterData` in `queries/analysis.ts`.
- From this task on, `runAnalysis` passes `withDerived(filterRuns(excludeShort ? dropShort(runRows()) : runRows(), run))`, and `scatterAnalysis` does the same, to the range-based functions. Tranche 3 needs `RunRow` there.
- `GET /api/analysis/scatter?from&to&run&x&y`, where `y` is `z.string().transform(s => s.split(",")).pipe(z.array(z.enum(RUN_FIELD_KEYS)).min(1).max(2))`.

- [ ] Write the failing tests:
  - `linearFit([[0,1],[1,3],[2,5]])` → slope 2, intercept 1, r2 1.
  - `linearFit([[1,1],[1,2]])` → null.
  - `withDerived`: a run at 4 m/s has `paceS` 250; speed 0 gives `paceS` null; 3 m/s at 150 bpm over 1500 s gives `ef` 1.2; under 1200 s `ef` is null; runs on 2026-01-01 and 2026-01-04 give `restDays` `[null, 3]`.
  - `scatterData`: with `avgHr` 150 and 160 and `maxHr` 180 and null, the maxHr series has 1 point and `fit` null, and the avgHr series has 2 points. x `day` has a `trend`; x `distanceM` has none.
- [ ] Run them and see them FAIL.
- [ ] Implement.
- [ ] Run them and see them PASS.
- [ ] Commit "Compute scatter series with fits for any run fields".

### Task 2.2: Explorer and Pace & HR tabs

**Files:** create `src/components/charts/scatter-option.ts` (with a test) and `src/components/analysis/scatter-card.tsx`, `explorer-tab.tsx` and `pace-hr-tab.tsx`.

**Produces:**

- `scatterOption({ data: ScatterData; colors: string[]; palette; format: (kind, v: number) => string }): EChartsOption`
  - For `day`, the x axis is `time`, with values × 86 400 000.
  - A second y field whose `kind` differs from the first gets its own right axis. An example is pace and distance over time, the sheet's "Avg Pace (sx) / Distance (dx)" chart.
  - Each series draws its points, its fit as a 2-point line across the x extent, and its `trend` when present.
  - The tooltip shows the run's date, its name and the values.
- `ScatterCard({ x, ys, params, title })` calls `scatterQuery`.
- The Explorer: x and y selects over `RUN_FIELD_META`, with an optional second y.
  - The choice is kept in `analysis.explorer`.
  - The default is x `distanceM`, y `avgHr`.
- Pace & HR is a client list of `ScatterCard` presets, with no server code:
  - HR vs distance (`distanceM`; `maxHr`, `avgHr`)
  - HR vs pace (`paceS`; `maxHr`, `avgHr`)
  - HR over time (`day`; `maxHr`, `avgHr`)
  - pace over time (`day`; `paceS`, `bestPaceS`)
  - pace vs distance (`distanceM`; `paceS`)
  - EF over time (`day`; `ef`)

- [ ] Write the failing test:
  - x `day` gives a `time` axis.
  - A fit adds a line with 2 points, and `fit: null` adds none.
  - The y fields `paceS` and `distanceM` give 2 y axes; `avgHr` and `maxHr` give 1.
- [ ] Run it and see it FAIL.
- [ ] Implement.
- [ ] Run it and see it PASS, then run `npm run check`.
- [ ] Commit "Add the explorer and pace and HR tabs".

**T2 verification:**

- The checks pass.
- On the prod copy:
  - HR vs distance shows a rising max-HR fit, as in the sheet.
  - The explorer with x `avgCadence` and y `paceS` draws points.
  - `maxPowerW` draws fewer points and no error.

---

**T2 status (2026-12-02): done.**

- Commits: `eee7fe5` (plan for the short-run filter), `4920969`, `f9aeac0` and `d477995`. The final review of T2 and T3 was merged, and its fixes came in one wave, `b406a22`..`ac6b5c5`.
- The owner asked for these during the tranche:
  - the short-run filter (under 2 km, on by default);
  - R² on the scatter charts;
  - the EF definition under its chart.
- Checked with tsx on the prod copy: on HR against distance, the max-HR fit rises by +0.93 bpm per km, as in the sheet, but with R² 0.09.
- Not seen in a browser: the legend, the R² end labels and the explorer.

---

## Tranche 3: Distribution and Summary

### Task 3.1: Distribution and stats

**Files:**

- Modify `stats.ts` and its test.
- Create `src/lib/analysis/distribution.ts` and its test.
- Add `distribution` and `stats` to `RunAnalysis`.

**Produces:**

- `stdev(values: number[]): number | null`, null below 2 values.
- `quantile(values: number[], p: number): number | null`
- `type Bin = { from: number; to: number; count: number }` and `histogram(values: number[], width: number): Bin[]`. Bins start at `floor(min/width)*width`, and empty bins are kept.
- `PERCENTILES = [0.98, 0.9, 0.8, 0.7, 0.5, 0.25, 0.1, 0.05, 0.02]`
- `type RunDistribution = { distanceKm: Bin[]; pacePercentiles: { p: number; value: number|null }[]; distancePercentiles: same; rest: { dates: string[]; days: number[]; mean: (number|null)[]; fit: LinearFit|null } }`
  - `distanceKm` uses 2 km bins.
  - `rest.mean` is `trailingMean(days, days.length)`, which is the expanding mean.
- `type StatRow = { field: RunFieldKey; sum: number|null; mean: number|null; stdev: number|null }`, with one row for each Excel field.
  - `sum` is set only for `distanceM`, `movingS`, `elevGainM`, `elevLossM` and `steps`.
  - Mean pace is `paceSeconds(Σdistance / Σmoving)`, not the mean of paces.
- `distributionData(rows: RunRow[]): RunDistribution` and `runStats(rows: RunRow[]): StatRow[]`, both over the runs in the range.

- [ ] Write the failing tests:
  - `stdev([2,4,4,4,5,5,7,9])` ≈ 2.138090; `quantile([1,2,3,4], 0.5)` = 2.5 and at 0.9 = 3.7.
  - `histogram([3.6, 4.2, 9.9], 2)` gives bins 2–4:1, 4–6:1, 6–8:0, 8–10:1.
  - The 0.5 pace percentile of 300 and 360 is 330.
  - Runs on days 1, 4 and 5 give `rest.days` `[3, 1]`.
  - Zero runs give every stat null.
- [ ] Run them and see them FAIL.
- [ ] Implement.
- [ ] Run them and see them PASS.
- [ ] Commit "Compute run distributions and summary statistics".

### Task 3.2: Distribution and Summary tabs

**Files:** `src/components/analysis/distribution-tab.tsx`, `summary-tab.tsx` and `stats-table.tsx`.

- Distribution shows, all via `barsLineOption`:
  - the histogram;
  - the two percentile charts, with the formatted values as labels;
  - the rest-day bars with the mean line and the fit.
- Summary shows:
  - the stats table, formatted by `RUN_FIELD_META` kind;
  - the yearly totals with the goal row, from `volume.years` and `volume.goal`.
- Summary becomes the default tab, and the goal card moves here from the Volume tab, so the goal has one home.

- [ ] Build the tabs, then run `npm run check`.
- [ ] Commit "Add the distribution and summary tabs".

**T3 verification:** on the prod copy, the "all" range comes close to the sheet: 102 runs, 888 km and 5:59/km at the sheet's date. The prod copy is newer, so pick a matching range.

---

**T3 status (2026-12-02): done.**

- Commits: `1f1941e`, `2b74a60` and `b8ffee4`, plus the merged fix wave.
- The owner asked for these during the tranche:
  - a choice of histogram bin width (1, 2, 5 or 10 km);
  - rest-day bars coloured by fixed bands;
  - the σ spread bar in the stats table, with min and max.
- The percentile bars now show the value as the height, not the percentile, which is a change from the sheet.
- Checked with tsx on the prod copy, over 70 runs to 2026-07-31. The averages match the sheet: HR 152 against 155, cadence 159 against 158, stride 1.09, GCT 269 against 270, power 260 against 258.
- Two differences remain:
  - Mean pace is 5:52 against the sheet's 5:59, because the app uses Σdistance/Σtime.
  - Rest days are 4.5 against the sheet's 8, because the database starts in Sep 2025.
- Not seen in a browser.

---

## Tranche 4: Training standards

### Task 4.1: Long runs, intensity, ramp and VDOT history

**Files:**

- Create `src/lib/analysis/standards.ts` and `vdot-history.ts`, with tests.
- Modify `src/lib/training/fitness.ts` to export `AEROBIC_CROSS`.
- Add `standards` to `RunAnalysis`.

**Produces:**

- `longRunsByWeek(rows, from, to): { weeks: string[]; km: number[]; longestKm: number[]; share: (number|null)[] }`. `share` is the longest run divided by the week's km.
- `intensityByWeek(rows, from, to): { weeks: string[]; low: number[]; moderate: number[]; high: number[] }`. It sums `zoneS` per week, then calls `zoneShares` from `src/lib/training/intensity.ts`. A week with no zone data gives 0/0/0.
- `rampByWeek(days: LoadDay[], from: string): { weeks: string[]; ramp: (number|null)[] }`
  - The ramp is CTL on Monday minus CTL 7 days before.
  - It is null when either day is missing.
  - The input is `trainingLoadSeries` over all sports, and the UI caption says "all sports".
- `vdotAt(activities: TrainingActivity[], date: string): number | null` takes one date.
- `vdotHistory(activities: TrainingActivity[], from: string, to: string): { weeks: string[]; vdot: (number|null)[] }` calls `vdotAt` at each week end.
  - `vdotAt` calls `pickVdot(effortCandidates(past), { today: weekEnd, runDates, crossDates })`.
  - It builds the arguments the way `fitnessSnapshot` does (`src/lib/training/fitness.ts:119`), using `AEROBIC_CROSS` and `!isEbike(typeKey)`.
  - It ignores the manual `training.vdot` setting, which the caption states.
- `runAnalysis` reads `trainingActivities(db)` once and gets both the load series and the VDOT inputs from it.

- [ ] Write the failing tests:
  - zoneS `[600,600,300,300,200]` gives 0.6 / 0.15 / 0.25.
  - A hand-built `LoadDay[]` with constant `ctl` gives a ramp of all 0.
  - A Monday before the first `LoadDay` gives null.
  - A 5k race in week 2 gives null for week 1 and a value from week 2 on.
  - `longRunsByWeek` over an empty range gives zeros for `km` and `longestKm`.
  - A week with runs of 10 and 5 km gives `km` 15, `longestKm` 10 and `share` ≈ 0.667.
- [ ] Run them and see them FAIL.
- [ ] Implement.
- [ ] Run them and see them PASS.
- [ ] Commit "Compute long runs, intensity by week, ramp rate and VDOT history".

### Task 4.2: Training tab

**Files:** `src/components/analysis/training-tab.tsx`.

- Long runs: bars with the share line on the right axis (`barsLineOption`).
- Intensity: stacked bars through `DailyChart` with `stack`, colored by `palette.intensity`.
- Ramp: bars.
- VDOT: a line.

- [ ] Build the tab, then run `npm run check`.
- [ ] Commit "Add the training standards tab".

**T4 verification:** on the prod copy, the VDOT line ends near the value in `FitnessCard`. The manual VDOT can explain a difference.

---

**T4 status (2026-12-03): done.**

- Commits: `16c7151`, `21a0c7a` (σ-bar tooltip and T2/T3 leftovers), `950755d`, `29c2777`, plus the merged fix wave `fca70b6`..`ce7005d`.
- The ramp now measures the change over the labelled week (plan said "CTL on Monday", which lagged the other series by a week).
- The intensity caption names the watch's %-of-max-HR zones. Threshold-based zones are later work the owner chose.
- Checked with tsx on the prod copy: the last VDOT is 39.9, the same as `FitnessCard`.
- Not seen in a browser.

---

## Tranche 5: Plan Progress

### Task 5.1: KPIs and endpoint

**Files:**

- Create `src/lib/analysis/plan-progress.ts` (with a test) and `src/app/api/plans/[id]/progress/route.ts`.
- Add a route test following `src/app/api/plans/[id]/route.test.ts`: `vi.stubEnv("DATA_DIR", tmp)`.
- Add `planProgress` to the queries.

**Produces:**

- `type ProgressKpi = { key: "kmPerWeek" | "longRun" | "ef" | "pace" | "avgHr" | "vdot"; start: number|null; now: number|null; better: "up" | "down" }`
- The two windows:
  - The start window is the 28 days before `startDate`.
  - The now window is the 28 days up to `min(today, endDate)`, clipped to start no earlier than `startDate`.
  - When `today < startDate`, every `now` is null (Review Focus 4).
- The metrics:
  - `kmPerWeek` is km ÷ (window days / 7).
  - `longRun` is the maximum.
  - `ef` and `avgHr` are medians.
  - `pace` is `paceSeconds(Σdistance/Σmoving)`, and `better` is "down".
  - `vdot` is `vdotAt(activities, windowEnd)`.
- `planProgressData(input: { rows: RunRow[]; activities: TrainingActivity[]; startDate: string; endDate: string }, today: string): ProgressKpi[]`
- `GET /api/plans/[id]/progress?today=` returns `{ from, to, kpis }`.
  - `from` is `startDate` minus 28 days and `to` is `min(today, endDate)`; the tab passes them to the analysis queries.
  - It answers 404 for an unknown plan, like `summary`.

- [ ] Write the failing tests:
  - A future plan gives every `now` null.
  - 10 km/week before the plan and 20 inside gives `kmPerWeek` 10 → 20.
  - A plan started 10 days ago gives a now window of 10 days.
  - The route answers 404 for an unknown id.
- [ ] Run them and see them FAIL.
- [ ] Implement.
- [ ] Run them and see them PASS.
- [ ] Commit "Compute plan progress KPIs".

### Task 5.2: Progress tab

**Files:**

- Create `src/components/plan/progress-tab.tsx`.
- Modify `src/app/(app)/plan/plan-view.tsx`: add a fourth `TabsTrigger value="progress"`.
- Modify `src/hooks/use-plans.ts`:
  - add `progress: ["plan-progress"] as const` to `planKeys`;
  - add `planProgressQuery(planId)`;
  - add a `planKeys.progress` line to `invalidatePlanning`.

- KPI tiles show start → now. The delta is colored `palette.status.success` when it moves the `better` way and `status.missed` otherwise. A null shows "–".
- Below the tiles it reuses the analysis components with `{ from, to, run: "all" }`:
  - long runs and weekly km (`training-tab` cards);
  - `ScatterCard` presets for EF, pace and HR over time;
  - the VDOT line.

  It adds no new chart code. A note links to the Goals tab for the predicted goal time.

- [ ] Build the tab, then run `npm run check`.
- [ ] Commit "Add the plan progress tab".

**T5 verification:** on the prod copy, the active plan's Progress tab shows the KPIs and charts, and a draft plan in the future shows "–" with no errors.

---

**T5 status (2026-12-03): done.**

- Commits: `ebe9767`, `2e9711f`, plus the merged fix wave.
- Changes after review, partly on the owner's decisions:
  - Each window shows its run counts.
  - EF, avg HR and pace use easy runs only. An easy run is Garmin's `trainingEffectLabel` RECOVERY or AEROBIC_BASE.
  - The start window stops at today.
  - km/week divides by at least 7 days.
  - A delta stays neutral below 3 runs.
- Checked with tsx on the prod copy, active plan, today 2026-12-01:
  - before the plan: 1 run, 1 easy;
  - last 4 weeks: 11 runs, 3 easy;
  - km/week 1.9 → 26.8;
  - long run 7.5 → 17.1 km;
  - VDOT 33.9 → 39.9.
  - A not-yet-started plan returns `started: false`.
- 834 tests. `npm run check` and `npm run build` green.
- Not seen in a browser.

---

## Verification (each tranche)

1. `npm run check` exits 0, gated directly with no pipe, and `npm run build` succeeds.
2. With `run-prod-copy`, open every analysis tab with range 3, 12 and all, and with the run filter set to all, road and trail. Open `/plan` and go to Progress. Do not sync on the prod copy.
3. Boundary check: a temporary `import "@/lib/analysis/volume"` in a component makes `npm run lint` fail. Revert it.
4. Add a status line to this plan (commits, test count, what was checked) and update the project memory. Stop and report in Italian.

## Execution

Use subagent-driven development through `tranche-step`, with one implementer and one reviewer per task. Later tasks build on earlier interfaces: `RawRun` → `RunRow` → `scatterData` → `ScatterCard` → the Progress tab. A reviewer gate catches a wrong signature before the next task builds on it.

## Later

- Stream-based charts: pace at a fixed HR, Pa:HR decoupling, the mean-max curve, and cadence against speed per km.
- The FastAPI port of `src/lib/analysis`, `queries/analysis.ts` and the three routes. The numpy definitions above are what make the numbers match.
