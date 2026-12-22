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

// A speed axis for a pace series: its range from the 2nd to the 98th percentile (a stop or a GPS spike is clipped at
// the edge), rounded outward to round paces, and the speeds of the round paces as ticks. The pace range is kept
// because the minor lines need the round pace step.
export function paceSpeedAxis(values: Series) {
  const span = percentileRange(values, 0.02, 0.98);
  if (!span) return undefined;
  const { min: fastest, max: slowest, interval } = niceRange(span.min, span.max, true);
  return {
    min: paceToSpeed(slowest),
    max: paceToSpeed(fastest),
    ticks: paceTickSpeeds(fastest, slowest, interval),
    fastest,
    slowest,
    interval,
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
