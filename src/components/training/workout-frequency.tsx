"use client";

import { format } from "date-fns";
import { useMemo } from "react";
import { CountBarChart, type CountBar } from "@/components/charts/count-bar-chart";
import { todayLocal } from "@/lib/dates";
import { countByMonth, countByWeekday, WEEKDAY_NAMES } from "@/lib/metrics/load";
import type { ActivityListItem } from "@/lib/queries/activities";

const monthDate = (month: string) => new Date(`${month}T12:00:00`);

export function frequencyBars(activities: ActivityListItem[], from: string, to: string) {
  const weekdays: CountBar[] = countByWeekday(activities).map((value, i) => ({
    label: WEEKDAY_NAMES[i].slice(0, 3),
    title: WEEKDAY_NAMES[i],
    value,
  }));
  const monthly = countByMonth(activities, from, to);
  // The longer the range, the less room per label: spell the year out for a year or less, shorten
  // it up to two years, and past that mark only the Januaries, by year.
  const label = (month: string, i: number) => {
    const january = month.endsWith("-01-01");
    const year = month.slice(0, 4);
    if (monthly.length > 24) return january ? year : "";
    const name = format(monthDate(month), "MMM");
    if (i !== 0 && !january) return name;
    return `${name}\n${monthly.length > 12 ? `'${year.slice(2)}` : year}`;
  };
  const months: CountBar[] = monthly.map(({ month, count, partial }, i) => ({
    label: label(month, i),
    title: format(monthDate(month), "MMMM yyyy"),
    value: count,
    note: partial ? "Partial month" : undefined,
    muted: partial,
  }));
  return { weekdays, months };
}

// How often you train: sessions per weekday and per month over the range, every sport together.
export function WorkoutFrequency({ activities, from }: { activities: ActivityListItem[]; from: string }) {
  const { weekdays, months } = useMemo(() => frequencyBars(activities, from, todayLocal()), [activities, from]);

  if (!activities.length) return <p className="text-muted-foreground text-sm">No workouts in this range.</p>;

  return (
    <div className="grid gap-4 sm:grid-cols-[2fr_3fr]">
      <div className="min-w-0">
        <p className="text-muted-foreground text-xs font-medium">Workouts by weekday</p>
        <CountBarChart bars={weekdays} />
      </div>
      <div className="min-w-0">
        <p className="text-muted-foreground text-xs font-medium">Workouts by month</p>
        <CountBarChart bars={months} />
      </div>
    </div>
  );
}
