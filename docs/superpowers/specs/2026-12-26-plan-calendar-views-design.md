# Plan month calendar and 4-week view: design

Issue #167. Approved by the owner on 2026-12-26.

## Why

The plan page shows one week at a time. The month view shows how a block builds. The 4-week view shows what comes before a race. Both are read-only; edits stay in the Week view.

## Goals and non-goals

- Goals: a Week / 4 weeks / Month switch on the Week tab, remembered across reloads; a Monday-first month grid; four week rows with phase and totals; a click on a week row opens it in the Week view; a phone layout with one dot per workout.
- Non-goals: a new API endpoint, editing or dragging in the new views, week counts other than 4, the dashboard widgets.

## Approaches

1. **One `/week` request per week, from the browser (picked).** The month makes 4 to 6 calls to the existing endpoint through `useQueries` over `planWeekQuery`. No server code; the numbers match the Week view because they come from the same evaluator; TanStack Query caches each week, so going back to Week is instant.
2. A new range endpoint. One request, but more server code to port to FastAPI later, and the issue rules it out.
3. The plan summary (`/summary`). It has per-week totals but no days, so it cannot fill the grid.

## Design

- `src/lib/training/calendar.ts`: `calendarWeeks(anchor, view)` returns the Monday dates to show. `"month"` gives every Monday whose week touches the anchor's month. `"4w"` gives four Mondays from the anchor's week. `shiftAnchor(anchor, view, step)` moves by a month or by four weeks.
- `src/hooks/use-plans.ts`: `usePlanWeeks(planId, weekStarts)` runs `useQueries` over `planWeekQuery`.
- `src/components/plan/calendar-view.tsx`: `MonthView` (7-column grid, days outside the month dimmed, today marked, compact workout lines with sport icon, intensity dot, planned duration and state) and `WeeksView` (one row per week: skeleton phase label, planned and done time, the seven days). Below `md`, a day shows one dot per workout, colored by state.
- `src/app/(app)/plan/plan-view.tsx`: holds the view (`useLocalStorage("plan.calendarView", "week")`) and the anchor date. Week keeps today's `WeekView`. A click on a week row sets the week and switches to Week.
- The view switch sits in the navigation row of each view.
- **Load against the plan** (added by the owner on 2026-12-26, same PR). `dayLoads(week: PlanWeek): Record<string, { planned: number; done: number }>` in `calendar.ts`. Planned is the sum of `estLoad` of the day's non-skipped workouts. Done is the `trainingLoad` of the activities dated that day (`activity.date`), each activity id counted once, whether matched or unplanned. A matched activity can sit under another day's workout, which is why grouping goes by the activity's own date. Each day cell shows a thin bar (`bg-muted` track, `bg-status-done` fill, width `done / planned`, capped at 100%) and "62/70". A day with load but no plan shows only the number. Each week row shows a wider bar with `summary.actualLoad / summary.plannedLoad`, the same numbers as the Week view's Load line. These are plain divs, not ECharts. Option 1 of 3; the other two were a week bar only (it hides which days made the gap) and an ECharts chart above the grid (it overlaps the Overview tab and waits on #124).
- State dots use the existing `bg-status-{done,partial,missed,skipped}` utilities. If a palette color is needed, it gets a new key in `chart-theme.ts`, not the intensity or status keys, so that #168 and #167 can merge in either order.

## Left to the builder

The exact compact tile layout, the arrow labels, and how many workout lines a month cell shows before "+N".
