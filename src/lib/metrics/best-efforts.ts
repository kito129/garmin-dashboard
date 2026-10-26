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
