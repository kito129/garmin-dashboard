"use client";

import type { ColumnDef, VisibilityState } from "@tanstack/react-table";
import { NotebookPen, Star } from "lucide-react";
import Link from "next/link";
import { SportIcon, SportLabel } from "@/components/sport";
import { Checkbox } from "@/components/ui/checkbox";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { MAX_COMPARE } from "@/lib/metrics/compare";
import { resultLabel } from "@/lib/metrics/padel";
import {
  formatDate,
  formatDistance,
  formatDuration,
  formatNumber,
  formatPace,
  formatSportSpeed,
} from "@/lib/metrics/units";
import type { ActivityListItem } from "@/lib/contract/activities";

// Undefined (not null) sorts last in TanStack Table.
const orUndefined = (value: number | null) => value ?? undefined;

const num = (text: string) => <span className="tabular-nums">{text}</span>;

// Win/loss is spelled out (W/L) and the score printed, so color is never the only cue.
function PadelResult({ sets }: { sets: NonNullable<ActivityListItem["padelSets"]> }) {
  const { label, text } = resultLabel(sets);
  return (
    <span
      className={`shrink-0 rounded px-1.5 py-0.5 text-xs font-semibold tabular-nums ${
        label === "W" ? "bg-brand text-brand-ink" : "bg-muted text-foreground"
      }`}
    >
      {label} {text}
    </span>
  );
}

export const columns: ColumnDef<ActivityListItem>[] = [
  {
    id: "select",
    header: () => null,
    cell: ({ row, table }) => {
      const full = table.getSelectedRowModel().rows.length >= MAX_COMPARE && !row.getIsSelected();
      return (
        <Checkbox
          checked={row.getIsSelected()}
          disabled={full}
          onCheckedChange={(checked) => row.toggleSelected(Boolean(checked))}
          onClick={(event) => event.stopPropagation()}
          aria-label="Select for comparison"
        />
      );
    },
    enableSorting: false,
    enableHiding: false,
  },
  {
    id: "date",
    header: "Date",
    accessorFn: (a) => a.startLocal,
    cell: ({ row }) => <span className="whitespace-nowrap">{formatDate(row.original.startLocal, true)}</span>,
    enableHiding: false,
  },
  {
    id: "name",
    header: "Activity",
    accessorFn: (a) => a.name ?? "",
    cell: ({ row }) => {
      const a = row.original;
      return (
        <div className="flex min-w-48 items-center gap-2">
          <SportIcon sport={a.sport} />
          <div className="min-w-0">
            <Link
              href={`/activities/${a.id}`}
              className="block truncate font-medium hover:underline"
              onClick={(event) => event.stopPropagation()}
            >
              {a.name || "Untitled"}
            </Link>
            {a.locationName && <div className="truncate text-xs text-muted-foreground">{a.locationName}</div>}
          </div>
          {a.padelSets && <PadelResult sets={a.padelSets} />}
          {a.note && (
            <Tooltip>
              <TooltipTrigger asChild>
                <NotebookPen className="size-3.5 shrink-0 text-muted-foreground" aria-label="Has a note" />
              </TooltipTrigger>
              <TooltipContent className="max-w-xs whitespace-pre-line">{a.note.slice(0, 280)}</TooltipContent>
            </Tooltip>
          )}
          {a.favorite && <Star className="size-3.5 shrink-0 fill-current text-status-favorite" aria-label="Favorite" />}
        </div>
      );
    },
    enableHiding: false,
  },
  {
    id: "type",
    header: "Type",
    accessorFn: (a) => a.typeKey,
    cell: ({ row }) => (
      <span className="whitespace-nowrap">
        <SportLabel sport={row.original.sport} typeKey={row.original.typeKey} />
      </span>
    ),
  },
  {
    id: "distance",
    header: "Distance",
    accessorFn: (a) => orUndefined(a.distanceM),
    cell: ({ row }) => num(formatDistance(row.original.distanceM)),
    sortUndefined: "last",
  },
  {
    id: "time",
    header: "Time",
    accessorFn: (a) => orUndefined(a.movingS ?? a.durationS),
    cell: ({ row }) => num(formatDuration(row.original.movingS ?? row.original.durationS)),
    sortUndefined: "last",
  },
  {
    id: "pace",
    header: "Pace / speed",
    accessorFn: (a) => orUndefined(a.avgSpeedMps),
    cell: ({ row }) => num(formatSportSpeed(row.original.sport, row.original.avgSpeedMps)),
    sortUndefined: "last",
  },
  {
    id: "gap",
    header: "GAP",
    accessorFn: (a) => orUndefined(a.gapMps),
    cell: ({ row }) => num(formatPace(row.original.gapMps)),
    sortUndefined: "last",
  },
  {
    id: "elevation",
    header: "Elev. gain",
    accessorFn: (a) => orUndefined(a.elevGainM),
    cell: ({ row }) => num(formatNumber(row.original.elevGainM, 0, " m")),
    sortUndefined: "last",
  },
  {
    id: "hr",
    header: "Avg HR",
    accessorFn: (a) => orUndefined(a.avgHr),
    cell: ({ row }) => num(formatNumber(row.original.avgHr, 0, " bpm")),
    sortUndefined: "last",
  },
  {
    id: "maxHr",
    header: "Max HR",
    accessorFn: (a) => orUndefined(a.maxHr),
    cell: ({ row }) => num(formatNumber(row.original.maxHr, 0, " bpm")),
    sortUndefined: "last",
  },
  {
    id: "power",
    header: "Power",
    accessorFn: (a) => orUndefined(a.avgPowerW),
    cell: ({ row }) => num(formatNumber(row.original.avgPowerW, 0, " W")),
    sortUndefined: "last",
  },
  {
    id: "cadence",
    header: "Cadence",
    accessorFn: (a) => orUndefined(a.avgCadence),
    cell: ({ row }) => num(formatNumber(row.original.avgCadence, 0)),
    sortUndefined: "last",
  },
  {
    id: "load",
    header: "Load",
    accessorFn: (a) => orUndefined(a.trainingLoad),
    cell: ({ row }) => num(formatNumber(row.original.trainingLoad, 0)),
    sortUndefined: "last",
  },
  {
    id: "te",
    header: "Aerobic TE",
    accessorFn: (a) => orUndefined(a.aerobicTe),
    cell: ({ row }) => num(formatNumber(row.original.aerobicTe, 1)),
    sortUndefined: "last",
  },
  {
    id: "calories",
    header: "Calories",
    accessorFn: (a) => orUndefined(a.calories),
    cell: ({ row }) => num(formatNumber(row.original.calories, 0, " kcal")),
    sortUndefined: "last",
  },
];

export const NUMERIC = new Set([
  "distance",
  "time",
  "pace",
  "gap",
  "elevation",
  "hr",
  "maxHr",
  "power",
  "cadence",
  "load",
  "te",
  "calories",
]);
export const DEFAULT_HIDDEN: VisibilityState = { gap: false, maxHr: false, cadence: false, te: false, calories: false };
