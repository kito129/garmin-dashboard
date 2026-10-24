import { format } from "date-fns";

// Calendar-day arithmetic on "YYYY-MM-DD" strings, at noon UTC so DST never shifts the day.
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Today in the server's (or browser's) time zone; TZ in the compose file sets it on the server.
export const todayLocal = () => format(new Date(), "yyyy-MM-dd");

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}
