import type { PlanProgress, ProgressKpi, ProgressWindow, RunRow } from "../contract/analysis";
import type { TrainingActivity } from "../contract/training";
import { addDays, daysBetween } from "../dates";
import { median } from "../metrics/stats";
import { paceSeconds } from "../metrics/units";
import { inRange, isEasyRun } from "./runs";
import { vdotAt } from "./vdot-history";

// Days in each of the two windows.
export const WINDOW_DAYS = 28;

type Kpis = Omit<ProgressKpi, "start" | "now">[];
type Values = Record<ProgressKpi["key"], number | null>;

// Lower heart rate and pace at the same work are better, so those two improve downward.
const ORDER: Kpis = [
  { key: "kmPerWeek", better: "up" },
  { key: "longRunKm", better: "up" },
  { key: "ef", better: "up" },
  { key: "pace", better: "down" },
  { key: "avgHr", better: "down" },
  { key: "vdot", better: "up" },
];

const nonNull = (values: (number | null)[]) => values.filter((v): v is number => v !== null);

// The KPIs of the runs in [from, to] (both days included) and the window's size. A window with no runs has 0 km/week
// and nulls elsewhere; a window that does not exist (to before from) is null throughout. Km per week divides by at
// least a week, so a window of a day or two is not scaled up.
function windowValues(
  rows: RunRow[],
  activities: TrainingActivity[],
  from: string,
  to: string,
): { values: Values; window: ProgressWindow } {
  const days = Math.max(0, daysBetween(from, to) + 1);
  if (days === 0) {
    const values = { kmPerWeek: null, longRunKm: null, ef: null, pace: null, avgHr: null, vdot: null };
    return { values, window: { from, to, days, runs: 0, easyRuns: 0 } };
  }
  const runs = inRange(rows, from, to);
  const distances = nonNull(runs.map((r) => r.distanceM));
  // Heart rate, pace and efficiency only mean something at the same effort, so they use the easy runs.
  const easy = runs.filter(isEasyRun);
  const timed = easy.filter((r) => r.distanceM !== null && r.movingS !== null && r.movingS > 0);
  const timedM = timed.reduce((sum, r) => sum + r.distanceM!, 0);
  const timedS = timed.reduce((sum, r) => sum + r.movingS!, 0);
  const values = {
    kmPerWeek: distances.reduce((sum, m) => sum + m, 0) / 1000 / (Math.max(days, 7) / 7),
    longRunKm: distances.length ? Math.max(...distances) / 1000 : null,
    ef: median(nonNull(easy.map((r) => r.ef))),
    pace: timedS > 0 ? paceSeconds(timedM / timedS) : null,
    avgHr: median(nonNull(easy.map((r) => r.avgHr))),
    vdot: vdotAt(activities, to),
  };
  return { values, window: { from, to, days, runs: runs.length, easyRuns: easy.length } };
}

// The 28 days before `startDate` against the latest 28 days of the plan, up to min(today, endDate) and no
// earlier than the start (a younger plan gets a shorter window). Neither window counts days after `today`:
// before the plan starts every `now` is null, and the start window ends at today when that is earlier.
// `rows` are the derived runs covering both windows, already cut for short runs.
export function planProgressData(
  input: { rows: RunRow[]; activities: TrainingActivity[]; startDate: string; endDate: string },
  today: string,
): Pick<PlanProgress, "windowDays" | "kpis" | "startWindow" | "nowWindow"> {
  const { rows, activities, startDate, endDate } = input;
  const dayBefore = addDays(startDate, -1);
  const start = windowValues(rows, activities, addDays(startDate, -WINDOW_DAYS), today < dayBefore ? today : dayBefore);
  const nowEnd = today < endDate ? today : endDate;
  const nowFrom = addDays(nowEnd, 1 - WINDOW_DAYS);
  const now = windowValues(rows, activities, nowFrom > startDate ? nowFrom : startDate, nowEnd);
  return {
    windowDays: WINDOW_DAYS,
    kpis: ORDER.map(({ key, better }) => ({ key, start: start.values[key], now: now.values[key], better })),
    startWindow: start.window,
    nowWindow: now.window,
  };
}
