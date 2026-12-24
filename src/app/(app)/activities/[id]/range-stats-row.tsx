"use client";

import { useId } from "react";
import { Button } from "@/components/ui/button";
import type { RangeCell } from "@/lib/metrics/range-stats";

// The numbers of the stretch the chart is zoomed to, under the readout of the sample at the cursor.
export function RangeStatsRow({
  cells,
  from,
  to,
  onClear,
}: {
  cells: RangeCell[];
  // The start and end of the range on the x axis, already formatted.
  from: string;
  to: string;
  onClear: () => void;
}) {
  const titleId = useId();
  return (
    <section className="mt-3 border-t pt-3" aria-labelledby={titleId}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">
          <span id={titleId}>Selected range</span>{" "}
          <span className="font-normal text-muted-foreground tabular-nums">{`${from} – ${to}`}</span>
        </h3>
        <Button variant="ghost" size="sm" onClick={onClear}>
          Clear
        </Button>
      </div>
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-x-4 gap-y-2">
        {cells.map((cell) => (
          <div key={cell.key}>
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {cell.color && <span className="inline-block h-0.5 w-3" style={{ background: cell.color }} aria-hidden />}
              {cell.label}
            </dt>
            <dd className="text-sm font-semibold tabular-nums">{cell.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
