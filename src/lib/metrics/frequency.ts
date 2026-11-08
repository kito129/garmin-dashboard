import { format } from "date-fns";
import { countByMonth, countByWeekday, type VolumeInput, WEEKDAY_NAMES } from "./load";

export type CountBar = {
  // Short axis label ("Mon"), and the full name for the tooltip ("Monday"). A label may be empty
  // or carry a second line ("Jan\n2026").
  label: string;
  title: string;
  value: number;
  // A line under the title in the tooltip, for a bar that needs a caveat.
  note?: string;
  // A bar that is low for a reason other than training, drawn pale.
  muted?: boolean;
};

const monthDate = (month: string) => new Date(`${month}T12:00:00`);

// Sessions per weekday and per month over a range, as bars. The longer the range, the less room per
// month label: the year is spelled out for a year or less, shortened up to two years, and past that
// only the Januaries are marked, by year.
export function workoutFrequency(
  activities: VolumeInput[],
  from: string,
  to: string,
): { weekdays: CountBar[]; months: CountBar[] } {
  const weekdays = countByWeekday(activities).map((value, i) => ({
    label: WEEKDAY_NAMES[i].slice(0, 3),
    title: WEEKDAY_NAMES[i],
    value,
  }));

  const monthly = countByMonth(activities, from, to);
  const label = (month: string, i: number) => {
    const january = month.endsWith("-01-01");
    const year = month.slice(0, 4);
    if (monthly.length > 24) return january ? year : "";
    const name = format(monthDate(month), "MMM");
    if (i !== 0 && !january) return name;
    return `${name}\n${monthly.length > 12 ? `'${year.slice(2)}` : year}`;
  };
  const months = monthly.map(({ month, count, partial }, i) => ({
    label: label(month, i),
    title: format(monthDate(month), "MMMM yyyy"),
    value: count,
    note: partial ? "Partial month" : undefined,
    muted: partial,
  }));
  return { weekdays, months };
}
