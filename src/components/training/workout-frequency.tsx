"use client";

import { useMemo } from "react";
import { CountBarChart } from "@/components/charts/count-bar-chart";
import { todayLocal } from "@/lib/dates";
import { workoutFrequency } from "@/lib/metrics/frequency";
import type { ActivityListItem } from "@/lib/contract/activities";

// How often you train: sessions per weekday and per month over the range, every sport together.
export function WorkoutFrequency({ activities, from }: { activities: ActivityListItem[]; from: string }) {
  const { weekdays, months } = useMemo(() => workoutFrequency(activities, from, todayLocal()), [activities, from]);

  if (!activities.length) return <p className="text-sm text-muted-foreground">No workouts in this range.</p>;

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
