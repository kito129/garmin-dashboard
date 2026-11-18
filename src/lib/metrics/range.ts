import { addDays, addMonths } from "../dates";

// The date-range choices shared by the Trends page and the cards that have a period of their own.
export const RANGES = { "3": "Last 3 months", "6": "Last 6 months", "12": "Last 12 months", all: "All time" } as const;
export type RangeKey = keyof typeof RANGES;

export const isRangeKey = (value: unknown): value is RangeKey =>
  typeof value === "string" && Object.hasOwn(RANGES, value);

// First day of a range as "YYYY-MM-DD". "All time" starts at the earliest activity, wherever it is
// in the list, or a year back when there is none.
export function rangeStart(range: RangeKey, activities: { startLocal: string }[], today: string): string {
  if (range !== "all") return addMonths(today, -Number(range));
  const earliest = activities.reduce<string | null>((min, a) => {
    const date = a.startLocal.slice(0, 10);
    return min === null || date < min ? date : min;
  }, null);
  return earliest ?? addDays(today, -365);
}

// First day of a range for the API: "All time" is left out so the server starts at the earliest activity.
export const rangeFrom = (range: RangeKey, today: string): string | undefined =>
  range === "all" ? undefined : addMonths(today, -Number(range));

// The activity explorer's date ranges, counted in days back from today.
export const EXPLORER_RANGES = {
  all: { label: "All time", days: null },
  "30": { label: "Last 30 days", days: 30 },
  "90": { label: "Last 90 days", days: 90 },
  "365": { label: "Last 12 months", days: 365 },
  ytd: { label: "This year", days: null },
} as const;
export type ExplorerRange = keyof typeof EXPLORER_RANGES;

// First day of an explorer range as "YYYY-MM-DD"; "All time" is left out so every activity matches.
export function explorerRangeStart(range: ExplorerRange, today: string): string | undefined {
  if (range === "ytd") return `${today.slice(0, 4)}-01-01`;
  const days = EXPLORER_RANGES[range].days;
  return days === null ? undefined : addDays(today, -days);
}
