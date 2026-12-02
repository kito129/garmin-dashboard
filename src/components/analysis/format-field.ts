import { format } from "date-fns";
import type { RunFieldKind } from "@/lib/contract/analysis";
import { formatDuration, formatNumber } from "@/lib/metrics/units";

const DAY_MS = 86_400_000;

// A field's SI value as text: pace in s/km, distance in m, durations in s, dates as epoch days.
export function formatField(kind: RunFieldKind, v: number): string {
  switch (kind) {
    case "pace":
      return `${formatDuration(v)} /km`;
    case "km":
      return formatNumber(v / 1000, 1, " km");
    case "duration":
      return formatDuration(v);
    case "date": {
      // The epoch day is UTC midnight; rebuild it as a local date so the day does not shift.
      const d = new Date(v * DAY_MS);
      return format(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()), "d MMM yyyy");
    }
    case "hr":
      return formatNumber(v, 0, " bpm");
    case "percent":
      return formatNumber(v, 1, "%");
    case "number":
      return String(Math.round(v * 100) / 100);
  }
}
