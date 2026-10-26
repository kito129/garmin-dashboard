import { type AxisRange, fitRange } from "./axis";

// Garmin's own fastest stretch over each distance, read per activity (best1k ... bestHalf).
export const EFFORTS = [
  { key: "best1k", label: "1 km", meters: 1000 },
  { key: "best5k", label: "5 km", meters: 5000 },
  { key: "best10k", label: "10 km", meters: 10_000 },
  { key: "bestHalf", label: "Half marathon", meters: 21_098 },
] as const;

export type Effort = (typeof EFFORTS)[number];
export type EffortKey = Effort["key"];
export type EffortRun = { id: number; name: string | null; startLocal: string } & Record<EffortKey, number | null>;

export type EffortDot = { id: number; name: string; startLocal: string; seconds: number };
// A point of the best-so-far line; `at` is a local wall-clock "YYYY-MM-DD HH:mm:ss".
export type RecordPoint = { at: string; seconds: number };
// Inclusive "YYYY-MM-DD" bounds.
export type EffortWindow = { from: string; to: string };

export type EffortSeries = {
  // Runs inside the window, oldest first.
  dots: EffortDot[];
  // The fastest of them.
  best: EffortDot | null;
  // The fastest time before the window, if any.
  carryIn: number | null;
  // Best so far over the whole history, from the window's start to its end. It starts at the
  // carry-in, so a run that did not beat an earlier record does not look like one.
  record: RecordPoint[];
  // Fits the dots in view only (an old record must not squash them) and always includes the
  // fastest; the record is pulled onto it so a line off the axis is not clipped away.
  axis: AxisRange | null;
};

export function effortSeries(runs: EffortRun[], key: EffortKey, window: EffortWindow): EffortSeries {
  const dateOf = (r: { startLocal: string }) => r.startLocal.slice(0, 10);
  const timed = runs.filter((r) => (r[key] ?? 0) > 0);
  const toDot = (r: EffortRun): EffortDot => ({ id: r.id, name: r.name ?? "", startLocal: r.startLocal, seconds: r[key]! });
  const inWindow = timed.filter((r) => dateOf(r) >= window.from && dateOf(r) <= window.to).map(toDot);

  const dots = [...inWindow].sort((a, b) => a.startLocal.localeCompare(b.startLocal) || a.id - b.id);
  // Scanned in the caller's order with a strict "<", the rule personalBests uses.
  const best = inWindow.reduce<EffortDot | null>((b, d) => (!b || d.seconds < b.seconds ? d : b), null);
  const before = timed.filter((r) => dateOf(r) < window.from).map((r) => r[key]!);
  const carryIn = before.length ? Math.min(...before) : null;

  const record: RecordPoint[] = [];
  let level = carryIn;
  if (carryIn !== null) record.push({ at: `${window.from} 00:00:00`, seconds: carryIn });
  for (const d of dots) {
    if (level === null || d.seconds < level) {
      level = d.seconds;
      record.push({ at: d.startLocal, seconds: d.seconds });
    }
  }
  if (level !== null) record.push({ at: `${window.to} 23:59:59`, seconds: level });

  const axis = fitRange(dots.map((d) => d.seconds), true);
  const onAxis = (seconds: number) => (axis ? Math.min(axis.max, Math.max(axis.min, seconds)) : seconds);
  return { dots, best, carryIn, record: record.map((p) => ({ ...p, seconds: onAxis(p.seconds) })), axis };
}

// The fastest run over each distance. On an exact tie the first run of the list wins, which is the
// newest when the list comes newest first.
export function personalBests<T extends EffortRun>(runs: T[]) {
  return EFFORTS.map((effort) => {
    const best = runs
      .filter((r) => r[effort.key])
      .reduce<T | null>((b, r) => (!b || r[effort.key]! < b[effort.key]! ? r : b), null);
    return { ...effort, best, seconds: best ? best[effort.key]! : null };
  });
}
