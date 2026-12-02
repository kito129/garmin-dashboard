import { format } from "date-fns";
import { RUN_FIELD_META, type RunFieldKey } from "@/lib/contract/analysis";
import { formatDuration, formatNumber } from "@/lib/metrics/units";

export const DAY_MS = 86_400_000;

// A "YYYY-MM-DD ..." string as a local date in `pattern`, read at noon so the day never shifts.
export const formatDay = (value: string, pattern: string) =>
  format(new Date(`${value.slice(0, 10)}T12:00:00`), pattern);

// A field's SI value as text: pace in s/km, distance in m, durations in s, dates as epoch days. Plain numbers
// carry the field's unit and group thousands.
export function formatField(field: RunFieldKey, v: number): string {
  const { kind, unit } = RUN_FIELD_META[field];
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
      return `${v.toLocaleString("en-GB", { maximumFractionDigits: 2 })}${unit ? ` ${unit}` : ""}`;
  }
}
