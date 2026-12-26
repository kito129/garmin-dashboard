"use client";

import { cn } from "@/lib/utils";

// One bar per lap on the whole activity's x axis, over the chart. A tap on a bar selects that lap.
export function LapStrip({
  bars,
  labels,
  selected,
  onSelect,
}: {
  // Each lap's left edge and width as fractions (0 to 1) of the x axis.
  bars: { left: number; width: number }[];
  // The accessible name of each bar, such as "Lap 3, 1.00 km".
  labels: string[];
  selected: number | null;
  onSelect: (index: number) => void;
}) {
  return (
    <div role="group" aria-label="Laps" className="relative h-8 w-full overflow-hidden rounded-md bg-muted">
      {bars.map((bar, i) => (
        <button
          key={i}
          type="button"
          aria-label={labels[i]}
          aria-pressed={selected === i}
          title={labels[i]}
          onClick={() => onSelect(i)}
          className={cn(
            "absolute inset-y-0 min-w-[2px] border-r border-background transition-colors outline-none hover:ring-2 hover:ring-ring hover:ring-inset focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
            selected === i ? "bg-primary" : "bg-muted-foreground/30 hover:bg-muted-foreground/50",
          )}
          style={{ left: `${bar.left * 100}%`, width: `${bar.width * 100}%` }}
        />
      ))}
    </div>
  );
}
