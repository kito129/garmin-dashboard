"use client";

import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { deltaPercent } from "@/lib/metrics/compare";
import { hasRoute, type Sport } from "@/lib/metrics/sport";
import {
  formatDate,
  formatDistance,
  formatDuration,
  formatNumber,
  formatPace,
  formatSportSpeed,
  paceSeconds,
} from "@/lib/metrics/units";
import { Key } from "./compare-panels";
import type { CompareItem } from "@/lib/contract/activities";

type Stats = CompareItem["stats"];
type Row = {
  label: string;
  value: (s: Stats) => number | null;
  format: (v: number | null) => string;
  show?: boolean;
  // Pace rows compare seconds per km; percent of a speed reads backwards for a pace.
  paceDelta?: boolean;
};

function Delta({ value, reference }: { value: number | null; reference: number | null }) {
  const pct = deltaPercent(value, reference);
  if (pct === null || Math.abs(pct) < 0.05) return null;
  return (
    <span className="ml-1.5 text-xs text-muted-foreground">
      {pct > 0 ? "+" : "−"}
      {Math.abs(pct).toFixed(1)}%
    </span>
  );
}

// Seconds per km slower (+) or faster (−) than the reference.
function PaceDelta({ value, reference }: { value: number | null; reference: number | null }) {
  const a = paceSeconds(value);
  const b = paceSeconds(reference);
  if (a === null || b === null || Math.abs(a - b) < 1) return null;
  return (
    <span className="ml-1.5 text-xs text-muted-foreground">
      {a > b ? "+" : "−"}
      {Math.round(Math.abs(a - b))}s
    </span>
  );
}

export function CompareStats({ items, sport, colors }: { items: CompareItem[]; sport: Sport; colors: string[] }) {
  const route = hasRoute(sport);
  const ref = items[0].stats;
  const onFoot = sport === "running" || sport === "hiking";

  const allRows: Row[] = [
    { label: "Distance", value: (s) => s.distanceM, format: (v) => formatDistance(v) },
    { label: "Moving time", value: (s) => s.movingS, format: (v) => formatDuration(v) },
    {
      label: onFoot ? "Avg pace" : "Avg speed",
      value: (s) => s.avgSpeedMps,
      format: (v) => formatSportSpeed(sport, v),
      paceDelta: onFoot,
    },
    {
      label: "Grade adjusted pace",
      value: (s) => s.gapMps,
      format: (v) => formatPace(v),
      show: sport === "running",
      paceDelta: true,
    },
    { label: "Elevation gain", value: (s) => s.elevGainM, format: (v) => formatNumber(v, 0, " m"), show: route },
    { label: "Avg heart rate", value: (s) => s.avgHr, format: (v) => formatNumber(v, 0, " bpm") },
    { label: "Max heart rate", value: (s) => s.maxHr, format: (v) => formatNumber(v, 0, " bpm") },
    { label: "Avg power", value: (s) => s.avgPowerW, format: (v) => formatNumber(v, 0, " W") },
    { label: "Cadence", value: (s) => s.avgCadence, format: (v) => formatNumber(v, 0) },
    { label: "Training load", value: (s) => s.trainingLoad, format: (v) => formatNumber(v, 0) },
    { label: "Aerobic TE", value: (s) => s.aerobicTe, format: (v) => formatNumber(v, 1) },
    { label: "Calories", value: (s) => s.calories, format: (v) => formatNumber(v, 0, " kcal") },
  ];
  const rows = allRows.filter((row) => row.show !== false && items.some((item) => row.value(item.stats) !== null));

  return (
    <Card>
      <CardContent className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead />
              {items.map((item, i) => (
                <TableHead key={item.id} className="text-right">
                  <span className="inline-flex items-center gap-1.5">
                    <Key color={colors[i]} />
                    {formatDate(item.startLocal)}
                  </span>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody className="tabular-nums">
            {rows.map((row) => (
              <TableRow key={row.label}>
                <TableCell className="text-muted-foreground">{row.label}</TableCell>
                {items.map((item, i) => (
                  <TableCell key={item.id} className="text-right whitespace-nowrap">
                    {row.format(row.value(item.stats))}
                    {i > 0 &&
                      (row.paceDelta ? (
                        <PaceDelta value={row.value(item.stats)} reference={row.value(ref)} />
                      ) : (
                        <Delta value={row.value(item.stats)} reference={row.value(ref)} />
                      ))}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
