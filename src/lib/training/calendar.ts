import type { PlanWeek, WeekActivity } from "@/lib/contract/plans";
import { addDays, addMonths } from "@/lib/dates";
import { periodStart } from "@/lib/metrics/load";

export type CalendarView = "week" | "4w" | "month";

// The Mondays of the weeks a view shows, oldest first. A month view covers every week that touches
// the month, so its first and last rows can hold days of the neighbouring months.
export function calendarWeeks(anchor: string, view: CalendarView): string[] {
  if (view === "week") return [periodStart(anchor, "week")];
  if (view === "4w") {
    const first = periodStart(anchor, "week");
    return [0, 7, 14, 21].map((days) => addDays(first, days));
  }
  const first = periodStart(anchor, "month");
  const lastDay = addDays(addMonths(first, 1), -1);
  const weeks: string[] = [];
  for (let monday = periodStart(first, "week"); monday <= lastDay; monday = addDays(monday, 7)) {
    weeks.push(monday);
  }
  return weeks;
}

// The date a calendar opens on: today, or the plan's first day when the plan has not started. Kept as a raw
// date, because rounding to a Monday would put a month view on the previous month in the first days of a month.
export function defaultAnchor(today: string, planStart: string): string {
  return planStart > today ? planStart : today;
}

// One step back or forward. A month view lands on the 1st, so the 31st never skips a short month.
export function shiftAnchor(anchor: string, view: CalendarView, step: 1 | -1): string {
  if (view === "month") return addMonths(periodStart(anchor, "month"), step);
  return addDays(periodStart(anchor, "week"), step * (view === "4w" ? 28 : 7));
}

export type DayLoad = { planned: number; done: number };

// Planned load is the load of the workouts set for the day. Done load is grouped by the activity's own
// date, not by the workout it is matched to, because a matched activity can be listed under another day's workout.
export function dayLoads(week: PlanWeek): Record<string, DayLoad> {
  const loads: Record<string, DayLoad> = {};
  const activities = new Map<number, WeekActivity>();
  for (const day of week.days) {
    loads[day.date] = { planned: 0, done: 0 };
    for (const workout of day.workouts) {
      if (workout.state !== "skipped") loads[day.date].planned += workout.estLoad ?? 0;
      if (workout.match) activities.set(workout.match.activity.id, workout.match.activity);
    }
    for (const activity of day.unplanned) activities.set(activity.id, activity);
  }
  for (const activity of activities.values()) {
    const load = loads[activity.date];
    if (load) load.done += activity.trainingLoad ?? 0;
  }
  for (const load of Object.values(loads)) {
    load.planned = Math.round(load.planned);
    load.done = Math.round(load.done);
  }
  return loads;
}
