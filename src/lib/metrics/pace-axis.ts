import { MIN_MINOR_GAP_PX, niceRange } from "./axis";
import { percentileRange, type Series } from "./stream-metrics";

// Pace is seconds per kilometre, the reciprocal of speed, so equal steps in pace are not equal steps in speed: a
// walked climb or a stop stretches the slow end of a pace axis and a fast section looks flat. The charts plot the
// line as speed instead (faster is higher, equal changes in speed take equal space) and write the ticks as min/km.
// These helpers convert only for drawing; the metric's values, labels and route colors stay in pace.

export const paceToSpeed = (secondsPerKm: number) => 1000 / secondsPerKm;
export const speedToPace = (metersPerSecond: number) => 1000 / metersPerSecond;

// Speeds of the paces from the slowest down to the fastest, `step` seconds apart: the ticks of a speed axis that
// read as round min/km, bottom to top.
export function paceTickSpeeds(fastest: number, slowest: number, step: number): number[] {
  const speeds: number[] = [];
  for (let pace = slowest; pace >= fastest; pace -= step) speeds.push(paceToSpeed(pace));
  return speeds;
}

// Round paces a tick can sit at, in seconds: every 30 s up to 10 min, every minute up to 20 min, then every 5 min.
const PACE_LADDER = [
  ...Array.from({ length: 17 }, (_, i) => 120 + i * 30),
  ...Array.from({ length: 10 }, (_, i) => 660 + i * 60),
  1500,
  1800,
];
// Even steps are used up to this many; a wider range needs the uneven ladder.
const MAX_EVEN_INTERVALS = 5;
// Tick labels closer than this blur into each other.
const MIN_TICK_GAP_PX = 28;

// Round paces along the ladder from the one just faster than `lo` to the one just slower than `hi`, as many as the
// plot can label. Round paces are not evenly spaced in speed, so a wide range gets many at the fast end and few at the
// slow end, where a minute of pace is only a small step in speed.
function ladderPaces(lo: number, hi: number, plotHeight: number): number[] {
  const fastest = PACE_LADDER.filter((p) => p <= lo).at(-1) ?? PACE_LADDER[0];
  let slowest = PACE_LADDER.find((p) => p >= hi) ?? PACE_LADDER.at(-1)!;
  if (slowest === fastest) slowest = PACE_LADDER[PACE_LADDER.indexOf(fastest) + 1] ?? fastest;
  const span = paceToSpeed(fastest) - paceToSpeed(slowest);
  const kept = [fastest];
  for (const pace of PACE_LADDER.filter((p) => p > fastest && p <= slowest)) {
    const gap = (plotHeight * (paceToSpeed(kept.at(-1)!) - paceToSpeed(pace))) / span;
    if (gap >= MIN_TICK_GAP_PX) kept.push(pace);
  }
  // The axis ends at the slowest tick: it replaces a last tick that is too close to it.
  if (kept.at(-1) !== slowest) {
    if (kept.length > 1) kept.pop();
    kept.push(slowest);
  }
  return kept;
}

// A speed axis for a pace series: its range from the 2nd to the 98th percentile (a stop or a GPS spike is clipped at
// the edge), rounded outward to round paces, and the speeds of the round paces as ticks. A range that fits in a few
// even steps gets them (`interval` is that step, which the minor lines need). A wider one, like a trail run with
// walked climbs, gets uneven round paces from a ladder, and no `interval`.
export function paceSpeedAxis(values: Series, plotHeight: number) {
  const span = percentileRange(values, 0.02, 0.98);
  if (!span) return undefined;
  const even = niceRange(span.min, span.max, true);
  if (even.min > 0 && (even.max - even.min) / even.interval <= MAX_EVEN_INTERVALS) {
    return {
      min: paceToSpeed(even.max),
      max: paceToSpeed(even.min),
      ticks: paceTickSpeeds(even.min, even.max, even.interval),
      fastest: even.min,
      slowest: even.max,
      interval: even.interval as number | undefined,
    };
  }
  const paces = ladderPaces(span.min, span.max, plotHeight);
  const [fastest, slowest] = [paces[0], paces.at(-1)!];
  return {
    min: paceToSpeed(slowest),
    max: paceToSpeed(fastest),
    ticks: paces.map(paceToSpeed).reverse(),
    fastest,
    slowest,
    interval: undefined as number | undefined,
  };
}

const MINOR_PACE_STEP = 10;

// The thin lines between the round ticks, every 10 s of pace. None when the major step is not a whole number of
// minor steps, or when the lines at the slow end of the axis, where they sit closest, would be less than a few
// pixels apart in `plotHeight` pixels.
export function paceMinorSpeeds(fastest: number, slowest: number, interval: number, plotHeight: number): number[] {
  if (interval <= MINOR_PACE_STEP || interval % MINOR_PACE_STEP !== 0) return [];
  const range = paceToSpeed(fastest) - paceToSpeed(slowest);
  const slowGap = (plotHeight * (paceToSpeed(slowest - MINOR_PACE_STEP) - paceToSpeed(slowest))) / range;
  if (!(slowGap >= MIN_MINOR_GAP_PX)) return [];
  const speeds: number[] = [];
  for (let pace = slowest; pace >= fastest; pace -= 1) {
    if (pace % MINOR_PACE_STEP === 0 && pace % interval !== 0) speeds.push(paceToSpeed(pace));
  }
  return speeds.sort((a, b) => a - b);
}
