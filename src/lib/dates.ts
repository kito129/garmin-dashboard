import { format } from "date-fns";

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Calendar-day arithmetic on "YYYY-MM-DD" strings, at noon UTC so DST never shifts the day.
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Whole months back or forward; a day that does not exist in the target month (31 Aug - 6 months)
// lands on that month's last day instead of spilling into the next one.
export function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1, 12));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0, 12)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString().slice(0, 10);
}

// Today in the server's (or browser's) time zone; TZ in the compose file sets it on the server.
export const todayLocal = () => format(new Date(), "yyyy-MM-dd");

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}

export const DAY_MS = 86_400_000;

// A "YYYY-MM-DD ..." string as a local date in `pattern`, read at noon so the day never shifts.
export const formatDay = (value: string, pattern: string) =>
  format(new Date(`${value.slice(0, 10)}T12:00:00`), pattern);
