"use client";

import type { useReactTable, VisibilityState } from "@tanstack/react-table";
import { Columns3, Search } from "lucide-react";
import { SportIcon } from "@/components/sport";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SPORT_LABELS, SPORTS, type Sport } from "@/lib/metrics/sport";
import type { ActivityListItem } from "@/lib/queries/activities";

export const RANGES = {
  all: { label: "All time", days: null },
  "30": { label: "Last 30 days", days: 30 },
  "90": { label: "Last 90 days", days: 90 },
  "365": { label: "Last 12 months", days: 365 },
  ytd: { label: "This year", days: null },
} as const;
export type Range = keyof typeof RANGES;

export function rangeStart(range: Range): string | null {
  const today = new Date();
  if (range === "ytd") return `${today.getFullYear()}-01-01`;
  const days = RANGES[range].days;
  if (!days) return null;
  const from = new Date(today.getTime() - days * 86_400_000);
  return from.toISOString().slice(0, 10);
}

type Props = {
  search: string;
  onSearchChange: (value: string) => void;
  range: Range;
  onRangeChange: (value: Range) => void;
  sports: Sport[];
  onToggleSport: (sport: Sport) => void;
  onClearSports: () => void;
  counts: Map<Sport, number>;
  table: ReturnType<typeof useReactTable<ActivityListItem>>;
  columnVisibility: VisibilityState;
};

export function ActivitiesFilters({
  search,
  onSearchChange,
  range,
  onRangeChange,
  sports,
  onToggleSport,
  onClearSports,
  counts,
  table,
}: Props) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
          <Input
            placeholder="Search name, place or notes"
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            className="pl-8"
          />
        </div>
        <Select value={range} onValueChange={(value) => onRangeChange(value as Range)}>
          <SelectTrigger className="w-40" aria-label="Date range">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(RANGES).map(([key, { label }]) => (
              <SelectItem key={key} value={key}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="ml-auto">
              <Columns3 />
              Columns
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>Visible columns</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {table
              .getAllLeafColumns()
              .filter((column) => column.getCanHide())
              .map((column) => (
                <DropdownMenuCheckboxItem
                  key={column.id}
                  checked={column.getIsVisible()}
                  onCheckedChange={(checked) => column.toggleVisibility(Boolean(checked))}
                  onSelect={(event) => event.preventDefault()}
                >
                  {String(column.columnDef.header)}
                </DropdownMenuCheckboxItem>
              ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by sport">
        {SPORTS.filter((sport) => counts.has(sport)).map((sport) => {
          const active = sports.includes(sport);
          return (
            <Button
              key={sport}
              size="sm"
              variant={active ? "secondary" : "ghost"}
              aria-pressed={active}
              onClick={() => onToggleSport(sport)}
              className={active ? "ring-ring/40 ring-1" : undefined}
            >
              <SportIcon sport={sport} />
              {SPORT_LABELS[sport]}
              <span className="text-muted-foreground tabular-nums">{counts.get(sport)}</span>
            </Button>
          );
        })}
        {sports.length > 0 && (
          <Button size="sm" variant="ghost" onClick={onClearSports}>
            Clear
          </Button>
        )}
      </div>
    </>
  );
}
