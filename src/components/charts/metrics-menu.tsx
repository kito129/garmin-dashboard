"use client";

import { ArrowDown, ArrowUp, SlidersHorizontal } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { metricRows, moveMetric, toggleMetric, type SportChartPrefs } from "@/lib/charts/prefs";
import type { MetricKey } from "@/lib/metrics/stream-metrics";

type Props = {
  // The metrics this activity recorded, in the standard order.
  metrics: { key: MetricKey; label: string }[];
  prefs: SportChartPrefs;
  onChange: (next: SportChartPrefs) => void;
};

export function MetricsMenu({ metrics, prefs, onChange }: Props) {
  const id = useId();
  const listRef = useRef<HTMLUListElement>(null);
  // The arrow to focus after a move that took the row to an end, where the pressed arrow turns disabled.
  const refocus = useRef<string | null>(null);
  useEffect(() => {
    if (!refocus.current) return;
    listRef.current?.querySelector<HTMLElement>(`[data-move="${refocus.current}"]`)?.focus();
    refocus.current = null;
  });
  const labels = new Map(metrics.map((metric) => [metric.key, metric.label]));
  const rows = metricRows(
    prefs.visible,
    metrics.map((metric) => metric.key),
  );
  const shownCount = rows.filter((row) => row.visible).length;
  const onlyOne = shownCount === 1;
  const lastVisible = shownCount - 1;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="icon-xs" aria-label="Chart metrics">
          <SlidersHorizontal />
        </Button>
      </PopoverTrigger>
      {/* Above the full screen overlay of the frame, which is z-50 too. */}
      <PopoverContent align="end" aria-label="Chart metrics" className="z-60 w-64">
        <ul ref={listRef} className="flex flex-col gap-1">
          {rows.map((row, index) => {
            const label = labels.get(row.key) ?? row.key;
            const checkId = `${id}-${row.key}`;
            return (
              <li key={row.key} className="flex items-center gap-2">
                <Checkbox
                  id={checkId}
                  checked={row.visible}
                  disabled={row.visible && onlyOne}
                  onCheckedChange={() => onChange({ ...prefs, visible: toggleMetric(prefs.visible, row.key) })}
                />
                <label htmlFor={checkId} className="flex-1 cursor-pointer truncate">
                  {label}
                </label>
                {row.visible && (
                  <>
                    <Button
                      variant="outline"
                      size="icon-xs"
                      aria-label={`Move ${label} up`}
                      data-move={`${row.key}:up`}
                      disabled={index === 0}
                      onClick={() => {
                        if (index === 1) refocus.current = `${row.key}:down`;
                        onChange({ ...prefs, visible: moveMetric(prefs.visible, row.key, "up") });
                      }}
                    >
                      <ArrowUp />
                    </Button>
                    <Button
                      variant="outline"
                      size="icon-xs"
                      aria-label={`Move ${label} down`}
                      data-move={`${row.key}:down`}
                      disabled={index === lastVisible}
                      onClick={() => {
                        if (index === lastVisible - 1) refocus.current = `${row.key}:up`;
                        onChange({ ...prefs, visible: moveMetric(prefs.visible, row.key, "down") });
                      }}
                    >
                      <ArrowDown />
                    </Button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
        <div className="flex items-center justify-between gap-2">
          <span id={`${id}-height`}>Panel height</span>
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            spacing={0}
            aria-labelledby={`${id}-height`}
            // A saved compact height matches neither item, so none is selected.
            value={prefs.height === "compact" ? "" : prefs.height}
            // Clicking the selected item reports an empty string: keep the choice.
            onValueChange={(value) => {
              if (value === "normal" || value === "tall") onChange({ ...prefs, height: value });
            }}
          >
            <ToggleGroupItem value="normal">Normal</ToggleGroupItem>
            <ToggleGroupItem value="tall">Tall</ToggleGroupItem>
          </ToggleGroup>
        </div>
      </PopoverContent>
    </Popover>
  );
}
