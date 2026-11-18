"use client";

import { formatDistance, formatHours, formatNumber } from "@/lib/metrics/units";
import type { SearchTotals } from "@/lib/contract/activities";

// Sums over every activity that matched the filters, computed by the server.
export function Totals({ totals }: { totals: SearchTotals }) {
  const stats = [
    ["Activities", String(totals.count)],
    ["Distance", formatDistance(totals.distance)],
    ["Time", formatHours(totals.time)],
    ["Elevation", formatNumber(totals.elevGain, 0, " m")],
    ["Training load", formatNumber(totals.load, 0)],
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
