import { rampColor } from "@/lib/color";
import type { Sport } from "./sport";
import type { MetricKey, Series } from "./stream-metrics";

// Coloring a route by a metric. MapLibre's `line-gradient` takes one input, `line-progress`: the
// fraction of the drawn line's length. So the metric is mapped onto that fraction here, measured
// over the very coordinates the map draws (the FIT distance comes from a wheel or the watch's
// smoothing and drifts from the polyline's length).

export type RoutePoints = {
  // [lon, lat] for every sample with a GPS fix, in order.
  coords: [number, number][];
  // The stream sample each coordinate came from, so metric values and hover indexes line up.
  index: number[];
  // Metres along the polyline up to each coordinate.
  cum: number[];
};

const EARTH_RADIUS_M = 6_371_008.8;
const RAD = Math.PI / 180;

// Equirectangular distance: exact enough between GPS samples a few metres apart.
function metres(a: [number, number], b: [number, number]) {
  const x = (b[0] - a[0]) * RAD * Math.cos(((a[1] + b[1]) / 2) * RAD);
  const y = (b[1] - a[1]) * RAD;
  return Math.hypot(x, y) * EARTH_RADIUS_M;
}

export function routePoints(lat: Series, lon: Series): RoutePoints {
  const coords: [number, number][] = [];
  const index: number[] = [];
  const cum: number[] = [];
  for (let i = 0; i < lat.length; i++) {
    const la = lat[i];
    const lo = lon[i];
    if (la === null || lo === null || la === undefined || lo === undefined) continue;
    const point: [number, number] = [lo, la];
    cum.push(coords.length ? cum[cum.length - 1] + metres(coords[coords.length - 1], point) : 0);
    coords.push(point);
    index.push(i);
  }
  return { coords, index, cum };
}

// A stop of the gradient: where along the line (0..1) and where on the ramp (0..1), or null where
// the metric has no value (a stop, a sensor gap).
export type GradientStop = [progress: number, t: number | null];

// The metric averaged over `buckets` equal stretches of the line: a few hundred stops keep the
// expression small and smooth out single-sample jitter. Empty stretches (a GPS gap drawn as one long
// segment) get no stop, so the line blends across them. `inverse` flips the ramp, so a fast pace
// reads as hot like a high speed does.
export function gradientStops(
  points: RoutePoints,
  values: Series,
  domain: { min: number; max: number },
  { inverse = false, buckets = 400 }: { inverse?: boolean; buckets?: number } = {},
): GradientStop[] {
  const total = points.cum.at(-1) ?? 0;
  if (total <= 0) return [];
  const sum = new Array<number>(buckets).fill(0);
  const count = new Array<number>(buckets).fill(0);
  const seen = new Array<boolean>(buckets).fill(false);
  for (let k = 0; k < points.coords.length; k++) {
    const b = Math.min(buckets - 1, Math.floor((points.cum[k] / total) * buckets));
    seen[b] = true;
    const v = values[points.index[k]];
    if (v === null || v === undefined) continue;
    sum[b] += v;
    count[b]++;
  }
  const span = domain.max - domain.min;
  const stops: GradientStop[] = [];
  for (let b = 0; b < buckets; b++) {
    if (!seen[b]) continue;
    let t: number | null = null;
    if (count[b]) {
      const raw = span > 0 ? (sum[b] / count[b] - domain.min) / span : 0.5;
      const clamped = Math.min(1, Math.max(0, raw));
      t = inverse ? 1 - clamped : clamped;
    }
    // The bucket centre: strictly ascending, as `interpolate` requires.
    stops.push([(b + 0.5) / buckets, t]);
  }
  return stops;
}

// The `line-gradient` paint value for the stops, or null when there is nothing to color.
export function gradientExpression(stops: GradientStop[], ramp: readonly string[], missing: string): unknown[] | null {
  if (!stops.length) return null;
  return [
    "interpolate",
    ["linear"],
    ["line-progress"],
    ...stops.flatMap(([progress, t]) => [progress, t === null ? missing : rampColor(ramp, t)]),
  ];
}

// The stream sample whose fix lies nearest to a point on the map (for hovering the route).
export function nearestSample(points: RoutePoints, lon: number, lat: number): number | null {
  let best = -1;
  let bestD = Infinity;
  const target: [number, number] = [lon, lat];
  for (let k = 0; k < points.coords.length; k++) {
    const d = metres(points.coords[k], target);
    if (d < bestD) {
      bestD = d;
      best = k;
    }
  }
  return best < 0 ? null : points.index[best];
}

// The coordinates recorded between two stream samples (inclusive), for highlighting a stretch.
export function coordsBetween(points: RoutePoints, from: number, to: number): [number, number][] {
  return points.coords.filter((_, k) => points.index[k] >= from && points.index[k] <= to);
}

// What the route map opens on: the metric a sport is usually read by, when the activity recorded it,
// and the 3D terrain for mountain activities.
const PREFERRED: Partial<Record<Sport, MetricKey>> = { running: "pace", cycling: "speed", hiking: "alt" };

export function defaultRouteView(sport: Sport, typeKey: string, available: MetricKey[]) {
  const preferred = PREFERRED[sport] ?? "hr";
  const colorBy: MetricKey | "sport" = available.includes(preferred) ? preferred : (available[0] ?? "sport");
  const terrain = sport === "hiking" || /trail|mountain/.test(typeKey);
  return { colorBy, terrain };
}
