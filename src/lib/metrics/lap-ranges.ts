import type { Streams } from "../fit/parse";
import { nearestIndex } from "./series";

// Sample indexes, first and last inclusive.
export type SampleRange = [number, number];

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

// One sample range per lap that has a start time, in lap order. A lap's `startTime` is epoch milliseconds and
// `totalElapsedTime` seconds, while the stream `t` is seconds from the first record, so offsets are measured
// from the first lap's start. Laps run on the wall clock, which includes pauses, like `t`.
export function lapRanges(laps: Record<string, unknown>[], streams: Streams): SampleRange[] {
  if (!streams.t.length) return [];
  const last = streams.t.length - 1;
  const timed = laps.filter((lap) => num(lap.startTime));
  if (!timed.length) return [];
  const origin = timed[0].startTime as number;

  const starts = timed.map((lap) => nearestIndex(streams.t, ((lap.startTime as number) - origin) / 1000));
  return timed.map((lap, i) => {
    const offset = ((lap.startTime as number) - origin) / 1000;
    const elapsed = lap.totalElapsedTime;
    const end = num(elapsed) ? nearestIndex(streams.t, offset + elapsed) : (starts[i + 1] ?? last);
    return [starts[i], Math.min(last, Math.max(starts[i], end))];
  });
}

// A sample range as percentages of the chart's x axis, the start and end a `dataZoom` action takes.
export function lapWindow(range: SampleRange, xs: number[]): { start: number; end: number } {
  const xMax = xs.at(-1) ?? 0;
  if (xMax === 0) return { start: 0, end: 100 };
  const at = (i: number) => (xs[Math.min(Math.max(i, 0), xs.length - 1)] / xMax) * 100;
  return { start: at(range[0]), end: at(range[1]) };
}

// Each lap's left edge and width as fractions (0 to 1) of the whole x axis, for a strip of bars over the chart.
export function lapBars(ranges: SampleRange[], xs: number[]): { left: number; width: number }[] {
  const xMax = xs.at(-1) ?? 0;
  if (xMax === 0) return ranges.map(() => ({ left: 0, width: 0 }));
  const at = (i: number) => xs[Math.min(Math.max(i, 0), xs.length - 1)];
  return ranges.map(([start, end]) => ({ left: at(start) / xMax, width: (at(end) - at(start)) / xMax }));
}

// The lap whose start and end both match the zoom range, or null; with several, the closest. A boundary matches
// within `tolerance` samples or on the same x value: on the distance axis a plateau (standing still at the start,
// a stop on a lap boundary) is a run of equal x, and the zoom reads back the last sample of that run.
export function currentLap(
  range: SampleRange | null,
  ranges: SampleRange[],
  xs: number[],
  tolerance = 3,
): number | null {
  if (!range) return null;
  const matches = (a: number, b: number) =>
    Math.abs(a - b) <= tolerance || (a >= 0 && a < xs.length && b >= 0 && b < xs.length && xs[a] === xs[b]);
  let found: number | null = null;
  let best = Infinity;
  ranges.forEach(([start, end], i) => {
    if (!matches(range[0], start) || !matches(range[1], end)) return;
    const distance = Math.abs(range[0] - start) + Math.abs(range[1] - end);
    if (distance < best) {
      best = distance;
      found = i;
    }
  });
  return found;
}
