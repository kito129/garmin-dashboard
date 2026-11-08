// Min and max of the non-null values, widened around the midpoint to at least `minSpan` so a
// near-constant series does not stretch a few units of noise across the whole chart. Null when empty.
export function valueDomain(values: (number | null)[], minSpan: number) {
  const present = values.filter((v): v is number => v !== null);
  if (!present.length) return null;
  const min = Math.min(...present);
  const max = Math.max(...present);
  if (max - min >= minSpan) return { min, max };
  const mid = (min + max) / 2;
  return { min: mid - minSpan / 2, max: mid + minSpan / 2 };
}

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex2 = (n: number) => Math.round(n).toString(16).padStart(2, "0");

// The color at `t` (0..1, clamped) along a ramp of hex stops, blended linearly between neighbors.
export function rampColor(ramp: readonly string[], t: number): string {
  const x = Math.min(1, Math.max(0, t)) * (ramp.length - 1);
  const i = Math.min(ramp.length - 2, Math.floor(x));
  if (i < 0) return ramp[0];
  const f = x - i;
  const [a, b] = [channels(ramp[i]), channels(ramp[i + 1])];
  return `#${a.map((c, k) => hex2(c + (b[k] - c) * f)).join("")}`;
}
