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

// One step back or forward. A month view lands on the 1st, so the 31st never skips a short month.
export function shiftAnchor(anchor: string, view: CalendarView, step: 1 | -1): string {
  if (view === "month") return addMonths(periodStart(anchor, "month"), step);
  return addDays(periodStart(anchor, "week"), step * (view === "4w" ? 28 : 7));
}
