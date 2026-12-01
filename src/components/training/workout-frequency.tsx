"use client";

import { CountBarChart } from "@/components/charts/count-bar-chart";
import type { CountBar } from "@/lib/metrics/frequency";

// How often you train: sessions per weekday and per month over the range, every sport together.
export function WorkoutFrequency({
  weekdays,
  months,
  count,
}: {
  weekdays: CountBar[];
  months: CountBar[];
  // Workouts in the range; none shows a note instead of empty bars.
  count: number;
}) {
  if (!count) return <p className="text-sm text-muted-foreground">No workouts in this range.</p>;

  return (
    <div className="grid gap-4 sm:grid-cols-[2fr_3fr]">
      <div className="min-w-0">
        <p className="text-xs font-medium text-muted-foreground">Workouts by weekday</p>
        <CountBarChart bars={weekdays} />
      </div>
      <div className="min-w-0">
        <p className="text-xs font-medium text-muted-foreground">Workouts by month</p>
        <CountBarChart bars={months} />
      </div>
    </div>
  );
}
