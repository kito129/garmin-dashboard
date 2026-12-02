"use client";

import { useChartPalette } from "@/components/charts/echart";

const BANDS = [
  { sigmas: 3, opacity: 0.15 },
  { sigmas: 2, opacity: 0.3 },
  { sigmas: 1, opacity: 0.55 },
];

// The spread of a field as three centred bands (±3σ, ±2σ, ±1σ) with a tick at the mean and markers at the
// real min and max. The scale reaches whichever is wider, the ±3σ bands or the min and max, so nothing is cut.
export function SigmaBar({
  mean,
  stdev,
  min,
  max,
  format,
  formatSpread,
}: {
  mean: number;
  stdev: number;
  min: number;
  max: number;
  format: (v: number) => string;
  formatSpread: (v: number) => string;
}) {
  const palette = useChartPalette();
  const lo = Math.min(mean - 3 * stdev, min);
  const hi = Math.max(mean + 3 * stdev, max);
  if (!(hi > lo)) return null;
  const at = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
  const title = `Mean ${format(mean)}, σ ${formatSpread(stdev)}, min ${format(min)}, max ${format(max)}`;

  return (
    <div role="img" aria-label={title} title={title} className="relative hidden h-3 w-40 shrink-0 sm:block">
      {BANDS.map(({ sigmas, opacity }) => (
        <div
          key={sigmas}
          className="absolute inset-y-0.5 rounded-sm"
          style={{
            left: at(mean - sigmas * stdev),
            width: `${((2 * sigmas * stdev) / (hi - lo)) * 100}%`,
            background: palette.series[0],
            opacity,
          }}
        />
      ))}
      {[min, max].map((v, i) => (
        <div
          key={i}
          className="absolute top-1/2 h-2 w-px -translate-y-1/2"
          style={{ left: at(v), background: palette.textSecondary }}
        />
      ))}
      <div className="absolute inset-y-0 w-0.5 -translate-x-1/2" style={{ left: at(mean), background: palette.text }} />
    </div>
  );
}
