export type Zone = { zone: number; low: number | null; high: number | null; seconds: number };
export type Zones = { hr: Zone[] | null; power: Zone[] | null };

type Fields = Record<string, unknown>;

const numbers = (value: unknown): (number | null)[] =>
  Array.isArray(value) ? value.map((v) => (typeof v === "number" && Number.isFinite(v) ? v : null)) : [];

// FIT time-in-zone: index 0 is time below zone 1, zone k spans boundary[k-1]..boundary[k].
function toZones(times: unknown, boundaries: unknown): Zone[] | null {
  const t = numbers(times);
  const b = numbers(boundaries).filter((v) => v !== null);
  if (!t.length || b.length < 2) return null;
  const zones: Zone[] = [];
  const below = t[0] ?? 0;
  if (below >= 1) zones.push({ zone: 0, low: null, high: b[0], seconds: below });
  for (let k = 1; k < b.length; k++) zones.push({ zone: k, low: b[k - 1], high: b[k], seconds: t[k] ?? 0 });
  return zones;
}

export function zonesFromFit(timeInZone: Fields[] | null | undefined): Zones {
  const session = timeInZone?.find((z) => z.referenceMesg === "session");
  if (!session) return { hr: null, power: null };
  return {
    hr: toZones(session.timeInHrZone, session.hrZoneHighBoundary),
    power: toZones(session.timeInPowerZone, session.powerZoneHighBoundary),
  };
}

// Without a FIT file, the activity summary still has hrTimeInZone_1..5 (no boundaries).
export function hrZonesFromSummary(raw: Record<string, unknown>): Zone[] | null {
  const zones = [1, 2, 3, 4, 5].map((zone) => ({
    zone,
    low: null,
    high: null,
    seconds: typeof raw[`hrTimeInZone_${zone}`] === "number" ? (raw[`hrTimeInZone_${zone}`] as number) : 0,
  }));
  return zones.some((z) => z.seconds > 0) ? zones : null;
}
