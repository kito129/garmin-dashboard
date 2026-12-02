"use client";

import { useChartPalette } from "@/components/charts/echart";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const BANDS = [
  { sigmas: 3, opacity: 0.15 },
  { sigmas: 2, opacity: 0.3 },
  { sigmas: 1, opacity: 0.55 },
];

// The share of a normal distribution inside each band, for the tooltip.
const SHARE = [
  { sigmas: 1, share: "≈68%" },
  { sigmas: 2, share: "≈95%" },
  { sigmas: 3, share: "≈99.7%" },
];

// The spread of a field as three centred bands (±3σ, ±2σ, ±1σ) with a tick at the mean and markers at the
// real min and max. The scale reaches whichever is wider, the ±3σ bands or the min and max, so nothing is cut.
// Hover or focus shows the numbers behind it.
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
  const label = `Mean ${format(mean)}, σ ${formatSpread(stdev)}, min ${format(min)}, max ${format(max)}`;
  // A field that is never negative has no band below 0.
  const bound = (v: number) => format(v < 0 && mean >= 0 ? 0 : v);
  const rows: { name: string; value: string; note?: string }[] = [
    { name: "Mean", value: format(mean) },
    { name: "σ", value: formatSpread(stdev) },
    ...SHARE.map(({ sigmas, share }) => ({
      name: `±${sigmas}σ`,
      value: `${bound(mean - sigmas * stdev)} – ${bound(mean + sigmas * stdev)}`,
      note: `${share} of runs if normal`,
    })),
    { name: "Min", value: format(min) },
    { name: "Max", value: format(max) },
  ];

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div role="img" aria-label={label} tabIndex={0} className="relative hidden h-3 w-40 shrink-0 sm:block">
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
          <div
            className="absolute inset-y-0 w-0.5 -translate-x-1/2"
            style={{ left: at(mean), background: palette.text }}
          />
        </div>
      </TooltipTrigger>
      <TooltipContent className="grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5 tabular-nums">
        {rows.map(({ name, value, note }) => (
          <div key={name} className="contents">
            <span className="opacity-70">{name}</span>
            <span>
              {value}
              {note && <span className="ml-2 opacity-70">{note}</span>}
            </span>
          </div>
        ))}
      </TooltipContent>
    </Tooltip>
  );
}
