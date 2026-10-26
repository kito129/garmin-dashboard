const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

const toHex = (rgb: number[]) => `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;

// Color at position t (0..1) of a ramp of evenly spaced "#rrggbb" stops, blended in sRGB.
export function rampColor(stops: string[], t: number): string {
  if (Number.isNaN(t)) return stops[0];
  const at = Math.min(1, Math.max(0, t)) * (stops.length - 1);
  const lo = Math.floor(at);
  if (lo >= stops.length - 1) return stops[stops.length - 1];
  const [from, to] = [channels(stops[lo]), channels(stops[lo + 1])];
  return toHex(from.map((c, i) => c + (to[i] - c) * (at - lo)));
}

export const rampGradientCss = (stops: string[]) => `linear-gradient(to right, ${stops.join(", ")})`;

// Min and max of the non-null values, widened around the midpoint to at least `minSpan` so a
// near-constant series does not stretch a few beats across the whole ramp. Null when empty.
export function valueDomain(values: (number | null)[], minSpan: number) {
  const present = values.filter((v): v is number => v !== null);
  if (!present.length) return null;
  const min = Math.min(...present);
  const max = Math.max(...present);
  if (max - min >= minSpan) return { min, max };
  const mid = (min + max) / 2;
  return { min: mid - minSpan / 2, max: mid + minSpan / 2 };
}
