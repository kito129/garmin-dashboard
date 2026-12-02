"use client";

import type { RangeParams, RunFieldKey } from "@/lib/contract/analysis";
import { ScatterCard } from "./scatter-card";

const PRESETS: { title: string; x: RunFieldKey; ys: RunFieldKey[]; description?: string }[] = [
  { title: "HR vs distance", x: "distanceM", ys: ["maxHr", "avgHr"] },
  { title: "HR vs pace", x: "paceS", ys: ["maxHr", "avgHr"] },
  { title: "HR over time", x: "day", ys: ["maxHr", "avgHr"], description: "With the mean of the last ten runs." },
  { title: "Pace over time", x: "day", ys: ["paceS", "bestPaceS"], description: "With the mean of the last ten runs." },
  { title: "Pace vs distance", x: "distanceM", ys: ["paceS"] },
  {
    title: "Efficiency over time",
    x: "day",
    ys: ["ef"],
    description:
      "Efficiency factor = grade-adjusted speed (m/min) ÷ average heart rate, for runs of 20 minutes or more with heart rate. It falls back to average speed when a run has no grade-adjusted speed. Higher means more distance per heartbeat. The solid line is the mean of the last 10 runs; the dashed line is the linear trend.",
  },
];

export function PaceHrTab({ params }: { params: RangeParams }) {
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      {PRESETS.map((p) => (
        <ScatterCard key={p.title} {...p} params={params} />
      ))}
    </div>
  );
}
