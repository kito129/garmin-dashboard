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
