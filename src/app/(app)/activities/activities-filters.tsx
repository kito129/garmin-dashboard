"use client";

import type { useReactTable } from "@tanstack/react-table";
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
import { SEARCH_TEXT_MAX, type ActivityListItem } from "@/lib/contract/activities";
import { EXPLORER_RANGES, type ExplorerRange } from "@/lib/metrics/range";

type Props = {
  search: string;
  onSearchChange: (value: string) => void;
  range: ExplorerRange;
  onRangeChange: (value: ExplorerRange) => void;
  sports: Sport[];
  onToggleSport: (sport: Sport) => void;
  onClearSports: () => void;
  counts: Partial<Record<Sport, number>>;
  table: ReturnType<typeof useReactTable<ActivityListItem>>;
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
          <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search name, place or notes"
            value={search}
            maxLength={SEARCH_TEXT_MAX}
            onChange={(event) => onSearchChange(event.target.value)}
            className="pl-8"
          />
        </div>
        <Select value={range} onValueChange={(value) => onRangeChange(value as ExplorerRange)}>
          <SelectTrigger className="w-40" aria-label="Date range">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(EXPLORER_RANGES).map(([key, { label }]) => (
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
        {SPORTS.filter((sport) => counts[sport] !== undefined).map((sport) => {
          const active = sports.includes(sport);
          return (
            <Button
              key={sport}
              size="sm"
              variant={active ? "secondary" : "ghost"}
              aria-pressed={active}
              onClick={() => onToggleSport(sport)}
              className={active ? "ring-1 ring-ring/40" : undefined}
            >
              <SportIcon sport={sport} />
              {SPORT_LABELS[sport]}
              <span className="text-muted-foreground tabular-nums">{counts[sport]}</span>
            </Button>
          );
        })}
        {sports.length > 0 && (
          <Button size="sm" variant="ghost" onClick={() => onClearSports()}>
            Clear
          </Button>
        )}
      </div>
    </>
  );
}
