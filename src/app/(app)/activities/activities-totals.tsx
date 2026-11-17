"use client";

import { formatDistance, formatHours, formatNumber } from "@/lib/metrics/units";
import type { ActivityListItem } from "@/lib/contract/activities";

export function Totals({ rows }: { rows: ActivityListItem[] }) {
  const sum = (pick: (a: ActivityListItem) => number | null) => rows.reduce((total, a) => total + (pick(a) ?? 0), 0);
  const stats = [
    ["Activities", String(rows.length)],
    ["Distance", formatDistance(sum((a) => a.distanceM))],
    ["Time", formatHours(sum((a) => a.movingS ?? a.durationS))],
    [
      "Elevation",
      formatNumber(
        sum((a) => a.elevGainM),
        0,
        " m",
      ),
    ],
    [
      "Training load",
      formatNumber(
        sum((a) => a.trainingLoad),
        0,
      ),
    ],
  ];
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
      {stats.map(([label, value]) => (
        <div key={label}>
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
