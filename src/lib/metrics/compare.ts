// Overlaid lines put every pair of colors side by side; only the first three categorical slots
// stay distinguishable for every pair (including color-vision deficiencies), so compare caps at 3.
export const MAX_COMPARE = 3;

const EARTH_RADIUS_M = 6_371_000;
const toRad = (deg: number) => (deg * Math.PI) / 180;

export function haversineM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a));
}

export type Comparable = {
  id: number;
  sport: string;
  startUtc: number;
  distanceM: number | null;
  startLat: number | null;
  startLon: number | null;
};

// "Same route" heuristic: same sport, start within `radiusM`, distance within `tolerance`.
// Newest first, so the reference is compared with the most recent attempts.
export function findSimilar<T extends Comparable>(
  target: Comparable,
  candidates: T[],
  { radiusM = 300, tolerance = 0.1 }: { radiusM?: number; tolerance?: number } = {},
): T[] {
  const { startLat, startLon, distanceM } = target;
  if (startLat === null || startLon === null || !distanceM) return [];
  return candidates
    .filter(
      (c) =>
        c.id !== target.id &&
        c.sport === target.sport &&
        c.startLat !== null &&
        c.startLon !== null &&
        c.distanceM !== null &&
        Math.abs(c.distanceM - distanceM) <= distanceM * tolerance &&
        haversineM(startLat, startLon, c.startLat, c.startLon) <= radiusM,
    )
    .sort((a, b) => b.startUtc - a.startUtc);
}

// Percent difference from the reference, or null when either side is missing.
export function deltaPercent(value: number | null, reference: number | null): number | null {
  if (value === null || reference === null || reference === 0) return null;
  return ((value - reference) / reference) * 100;
}

export function parseIds(param: string | string[] | undefined): number[] {
  const raw = Array.isArray(param) ? param.join(",") : (param ?? "");
  const ids = raw
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isSafeInteger(n) && n > 0);
  return [...new Set(ids)].slice(0, MAX_COMPARE);
}
