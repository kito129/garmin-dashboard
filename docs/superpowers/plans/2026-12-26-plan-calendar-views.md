# Plan month calendar and 4-week view: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Week / 4 weeks / Month switch to the plan's Week tab, with a read-only month grid and four week rows built from the existing `/week` endpoint.

**Architecture:** A pure function picks the Mondays to show. A hook fetches each of those weeks with `useQueries` over the existing `planWeekQuery`. A new client component draws the month grid and the week rows. `plan-view.tsx` holds the chosen view in local storage and the anchor date in state.

**Tech Stack:** Next.js 16, React 19, TanStack Query, Tailwind, shadcn, vitest.

**Spec:** `docs/superpowers/specs/2026-12-26-plan-calendar-views-design.md`, issue #167.

## Global Constraints

- No new API route and no server code. Weeks come from `GET /api/plans/[id]/week` via `planWeekQuery`.
- The new views are read-only: no `WorkoutDialogTrigger`, no add buttons, no drag.
- View values are `"week" | "4w" | "month"`, saved under the local storage key `plan.calendarView`, default `"week"`.
- Weeks start on Monday (`periodStart(date, "week")` from `@/lib/metrics/load`). Date math goes through `addDays` and `addMonths` from `@/lib/dates`.
- No hex values or Tailwind palette classes for data colors. Intensity dots reuse `bg-intensity-{low,moderate,high}`. State dots and the load fill reuse `bg-status-{done,partial,missed,skipped}`; the load track is `bg-muted`. Add no palette key (#168 rewrites `chart-theme.ts` values).
- No `<EChart` (the `frame-usage.test.ts` guard from #124).
- UI copy in English.

## Review Focus

- A month whose 1st is a Monday and that has 28 days (February 2027) shows exactly 4 rows, with no empty leading week.
- A month that needs 6 rows (August 2027: the 1st is a Sunday) shows all 6.
- Stepping months from the 31st (31 Jan 2027 → next) lands in February, not March.
- Stepping across the year boundary (December 2026 → next) gives January 2027.
- Weeks before the plan starts or after it ends still render (empty days, no crash), and a week still loading shows a skeleton row while the others render.

---

### Task 1: The weeks a view shows

**Files:**

- Create: `src/lib/training/calendar.ts`
- Test: `src/lib/training/calendar.test.ts`

**Interfaces:**

- Produces: `export type CalendarView = "week" | "4w" | "month"`; `calendarWeeks(anchor: string, view: CalendarView): string[]` (Monday dates, ascending); `shiftAnchor(anchor: string, view: CalendarView, step: 1 | -1): string`.

- [ ] **Step 1: Write the failing tests**

```ts
it("calendarWeeks for a month returns every Monday that touches it", () => {
  expect(calendarWeeks("2026-12-15", "month")).toEqual([
    "2026-11-30",
    "2026-12-07",
    "2026-12-14",
    "2026-12-21",
    "2026-12-28",
  ]);
});
it("calendarWeeks for 4 weeks starts at the anchor's week", () => {
  expect(calendarWeeks("2026-12-15", "4w")).toEqual(["2026-12-14", "2026-12-21", "2026-12-28", "2027-01-04"]);
});
it("calendarWeeks for a week is the anchor's Monday", () => {
  expect(calendarWeeks("2026-12-15", "week")).toEqual(["2026-12-14"]);
});
it("a 28-day month starting on Monday has 4 weeks", () => {
  expect(calendarWeeks("2027-02-10", "month")).toEqual(["2027-02-01", "2027-02-08", "2027-02-15", "2027-02-22"]);
});
it("a month starting on Sunday has 6 weeks", () => {
  expect(calendarWeeks("2027-08-01", "month")).toHaveLength(6);
  expect(calendarWeeks("2027-08-01", "month")[0]).toBe("2027-07-26");
});
it("shiftAnchor moves by a month from the 31st and across the year", () => {
  expect(shiftAnchor("2027-01-31", "month", 1)).toBe("2027-02-01");
  expect(shiftAnchor("2026-12-15", "month", 1)).toBe("2027-01-01");
  expect(shiftAnchor("2026-12-15", "month", -1)).toBe("2026-11-01");
});
it("shiftAnchor moves by four weeks or by one", () => {
  expect(shiftAnchor("2026-12-15", "4w", 1)).toBe("2027-01-11");
  expect(shiftAnchor("2026-12-15", "week", -1)).toBe("2026-12-07");
});
```

- [ ] **Step 2: Run** `npx vitest run src/lib/training/calendar.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** both functions. Month: from `periodStart(anchor, "month")`, take Mondays from `periodStart(first, "week")` while the Monday is ≤ the month's last day. `shiftAnchor` for `"month"` returns `addMonths(periodStart(anchor, "month"), step)`. For `"4w"` and `"week"` it returns the anchor's Monday plus `step * 28` or `step * 7` days.
- [ ] **Step 4: Run** the same command. Expected: 7 passed.
- [ ] **Step 5: Commit** with the pre-commit sequence: "Add calendarWeeks and shiftAnchor for the plan's month and 4-week views."

### Task 1b: Day loads against the plan

**Files:**

- Modify: `src/lib/training/calendar.ts`, `src/lib/training/calendar.test.ts`

**Interfaces:**

- Consumes: `PlanWeek`, `WeekWorkout`, `WeekActivity` from `@/lib/contract/plans`.
- Produces: `export type DayLoad = { planned: number; done: number }`; `dayLoads(week: PlanWeek): Record<string, DayLoad>`, with one key per date in `week.days`, every key present, and values rounded to whole numbers.

- [ ] **Step 1: Write the failing tests.** Build a minimal `PlanWeek` fixture with a small local helper and cast the parts the function does not read (`as unknown as PlanWeek`).
  - "dayLoads counts a matched activity on the day it was done": Tuesday's workout (`estLoad: 70`) is matched to an activity dated Wednesday with `trainingLoad: 62`. Expect `loads["…-tue"]` to be `{ planned: 70, done: 0 }` and `loads["…-wed"].done` to be `62`.
  - "dayLoads leaves skipped workouts out of the planned load": a skipped workout with `estLoad: 50` gives `planned: 0`.
  - "dayLoads adds unplanned activities and counts each activity once": an unplanned activity on Thursday (`trainingLoad: 30`) plus a matched one on Thursday (`40`) gives `done: 70`. The same activity id under two workouts counts once.
  - "dayLoads treats a null estLoad or trainingLoad as 0".
- [ ] **Step 2: Run** `npx vitest run src/lib/training/calendar.test.ts`. Expected: the 4 new tests FAIL.
- [ ] **Step 3: Implement `dayLoads`.** Start every day at `{0, 0}`. Planned: sum `w.estLoad ?? 0` over `day.workouts` with `state !== "skipped"`. Done: collect `w.match?.activity` and `day.unplanned` across all days into a `Map` by `id`, then add `trainingLoad ?? 0` to the entry for `activity.date`, if that date is in the week.
- [ ] **Step 4: Run** the same command. Expected: 11 passed.
- [ ] **Step 5: Commit:** "Add dayLoads: each day's done training load against the load the plan asked for."

### Task 2: Fetch several weeks and draw the month grid and week rows

**Files:**

- Modify: `src/hooks/use-plans.ts` (after `usePlanWeek`)
- Create: `src/components/plan/calendar-view.tsx`

**Interfaces:**

- Consumes: `calendarWeeks`, `CalendarView` from Task 1; `dayLoads` from Task 1b; `planWeekQuery`; `PlanWeek` and `WeekWorkout` from `@/lib/contract/plans`; `PlanSkeleton` and `PHASE_LABEL` from `@/lib/training/skeleton`.
- Produces:
  - `usePlanWeeks(planId: number, weekStarts: string[]): UseQueryResult<PlanWeek>[]`, built with `useQueries({ queries: weekStarts.map((w) => planWeekQuery(planId, w)) })`.
  - `CalendarView({ planId, view, anchor, onAnchorChange, onOpenWeek, skeleton, viewSwitch })`, where `view: "4w" | "month"`, `onOpenWeek: (weekStart: string) => void` and `viewSwitch: ReactNode`.
  - `ViewSwitch({ value, onChange }: { value: CalendarView; onChange: (v: CalendarView) => void })`: three toggle buttons labelled "Week", "4 weeks" and "Month".

- [ ] **Step 1: Add `usePlanWeeks`** to `use-plans.ts`.
- [ ] **Step 2: Build `calendar-view.tsx`.**
  - Navigation row: previous and next buttons (`aria-label` "Previous month" / "Next month" or "Previous 4 weeks" / "Next 4 weeks"), a "Today" button that sets the anchor to `todayLocal()`, the range label ("December 2026", or "14 Dec – 10 Jan 2027"), then `viewSwitch`.
  - Month: a Mon–Sun header and one row per week. A day outside the anchor's month gets `opacity-50`, today gets `border-brand`. A day lists its workouts as one compact line each: `SportIcon`, intensity dot, planned duration, and a check or a cross for done or missed. Show at most 3 lines, then "+N more". Below `md`, show one `size-2` dot per workout instead, colored by state: done or longer `bg-primary`, missed `bg-destructive`, the rest `bg-muted-foreground`. Unplanned activities get a dashed dot or line.
  - 4 weeks: one row per week, with the skeleton week's "Week N · Phase" badge when there is one, `formatMinutes(summary.doneS)` / `formatMinutes(summary.plannedS)`, and the seven days in the same compact cells.
  - Clicking a week row, or a month row's leading cell, calls `onOpenWeek(weekStart)`. Use a `button` with `aria-label` "Open the week of 14 Dec".
  - A week whose query is still pending renders `<Skeleton className="h-24" />` in its row.
  - Load: a `LoadBar({ done, planned, size }: { done: number; planned: number; size: "day" | "week" })` component in the same file. It draws a `bg-muted` track with a `bg-status-done` fill at `min(done / planned, 1)` and the text "done/planned". With `planned === 0` it shows only "done" (or nothing when that is 0 too). Each day cell gets `size="day"` from `dayLoads(week)[date]`. Each week row (and the leading cell of each month row) gets `size="week"` from `week.summary.actualLoad` and `week.summary.plannedLoad`, with `title="Training load done / planned"`.
- [ ] **Step 3: Run** `npm run typecheck && npm run lint`. Expected: no errors.
- [ ] **Step 4: Commit:** "Draw the plan's month grid and 4-week rows from the existing week endpoint."

### Task 3: The view switch on the Week tab

**Files:**

- Modify: `src/app/(app)/plan/plan-view.tsx` (state around line 153, Week `TabsContent` around line 253)
- Modify: `src/components/plan/week-view.tsx` (props, and the navigation row after the range label)

**Interfaces:**

- Consumes: `CalendarView`, `ViewSwitch`, the `CalendarView` component, `shiftAnchor`.
- Produces: `WeekView` gains an optional `viewSwitch?: ReactNode` prop, rendered after `ExportDialog` in its navigation row.

- [ ] **Step 1: In `plan-view.tsx`**, add `const [calendarView, setCalendarView] = useLocalStorage<CalendarView>("plan.calendarView", "week")`. Keep `week` as the anchor (today's fallback logic is unchanged). For `"week"`, render `WeekView` with `weekStart={periodStart(week, "week")}` and `viewSwitch`. Otherwise render the `CalendarView` component with `anchor={week}`, `onAnchorChange={setWeek}`, and `onOpenWeek={(w) => { setWeek(w); setCalendarView("week"); }}`. The previous and next arrows use `shiftAnchor`.
- [ ] **Step 2: Run** `npm run check`. Expected: exit code 0.
- [ ] **Step 3: Commit:** "Switch the plan's Week tab between the week, 4 weeks and month views."

## Verification (whole branch)

- `npx vitest run src/lib/training/calendar.test.ts` passes, and `npm run check` passes.
- `run-prod-copy` (with `GARMIN_API_KEY= API_KEY=`): walk every Given/When/Then of #167 on desktop and in a 390 px window, reload to check that the view is remembered, then step to a month before the plan's start. Check that a week's load bar matches the Load line of the same week in the Week view.
