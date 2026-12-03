import type { ProgressKpi, RunRow } from "../contract/analysis";
import type { TrainingActivity } from "../contract/training";
import { addDays, daysBetween } from "../dates";
import { median } from "../metrics/stats";
import { paceSeconds } from "../metrics/units";
import { inRange, isEasyRun } from "./runs";
import { vdotAt } from "./vdot-history";

const WINDOW_DAYS = 28;

type Kpis = Omit<ProgressKpi, "start" | "now">[];
type Values = Record<ProgressKpi["key"], number | null>;

// Lower heart rate and pace at the same work are better, so those two improve downward.
const ORDER: Kpis = [
  { key: "kmPerWeek", better: "up" },
  { key: "longRun", better: "up" },
  { key: "ef", better: "up" },
  { key: "pace", better: "down" },
  { key: "avgHr", better: "down" },
  { key: "vdot", better: "up" },
];

const nonNull = (values: (number | null)[]) => values.filter((v): v is number => v !== null);

// The KPIs of the runs in [from, to] (both days included). A window with no runs has 0 km/week and nulls
// elsewhere; a window that does not exist (to before from) is null throughout.
function windowValues(rows: RunRow[], activities: TrainingActivity[], from: string, to: string): Values {
  const days = daysBetween(from, to) + 1;
  if (days <= 0) return { kmPerWeek: null, longRun: null, ef: null, pace: null, avgHr: null, vdot: null };
  const runs = inRange(rows, from, to);
  const distances = nonNull(runs.map((r) => r.distanceM));
  // Heart rate, pace and efficiency only mean something at the same effort, so they use the easy runs.
  const easy = runs.filter(isEasyRun);
  const timed = easy.filter((r) => r.distanceM !== null && r.movingS !== null && r.movingS > 0);
  const timedM = timed.reduce((sum, r) => sum + r.distanceM!, 0);
  const timedS = timed.reduce((sum, r) => sum + r.movingS!, 0);
  return {
    kmPerWeek: distances.reduce((sum, m) => sum + m, 0) / 1000 / (days / 7),
    longRun: distances.length ? Math.max(...distances) / 1000 : null,
    ef: median(nonNull(easy.map((r) => r.ef))),
    pace: timedS > 0 ? paceSeconds(timedM / timedS) : null,
    avgHr: median(nonNull(easy.map((r) => r.avgHr))),
    vdot: vdotAt(activities, to),
  };
}

// The 28 days before `startDate` against the latest 28 days of the plan, up to min(today, endDate) and no
// earlier than the start (a younger plan gets a shorter window). Neither window counts days after `today`:
// before the plan starts every `now` is null, and the start window ends at today when that is earlier.
// `rows` are the derived runs covering both windows, already cut for short runs.
export function planProgressData(
  input: { rows: RunRow[]; activities: TrainingActivity[]; startDate: string; endDate: string },
  today: string,
): ProgressKpi[] {
  const { rows, activities, startDate, endDate } = input;
  const dayBefore = addDays(startDate, -1);
  const start = windowValues(rows, activities, addDays(startDate, -WINDOW_DAYS), today < dayBefore ? today : dayBefore);
  const nowEnd = today < endDate ? today : endDate;
  const nowFrom = addDays(nowEnd, 1 - WINDOW_DAYS);
  const now = windowValues(rows, activities, nowFrom > startDate ? nowFrom : startDate, nowEnd);
  return ORDER.map(({ key, better }) => ({ key, start: start[key], now: now[key], better }));
}
