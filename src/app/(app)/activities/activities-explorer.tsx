"use client";

import { useQuery } from "@tanstack/react-query";
import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  type RowSelectionState,
  type SortingState,
  type VisibilityState,
  useReactTable,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, Columns3, GitCompareArrows, NotebookPen, Search, Star } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { SportIcon, SportLabel } from "@/components/sport";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { fetchJson } from "@/lib/api";
import { MAX_COMPARE } from "@/lib/metrics/compare";
import { resultLabel } from "@/lib/metrics/padel";
import { SPORT_LABELS, SPORTS, type Sport } from "@/lib/metrics/sport";
import {
  formatDate,
  formatDistance,
  formatDuration,
  formatHours,
  formatNumber,
  formatPace,
  formatSportSpeed,
} from "@/lib/metrics/units";
import type { ActivityListItem } from "@/lib/queries/activities";

const RANGES = {
  all: { label: "All time", days: null },
  "30": { label: "Last 30 days", days: 30 },
  "90": { label: "Last 90 days", days: 90 },
  "365": { label: "Last 12 months", days: 365 },
  ytd: { label: "This year", days: null },
} as const;
type Range = keyof typeof RANGES;

function rangeStart(range: Range): string | null {
  const today = new Date();
  if (range === "ytd") return `${today.getFullYear()}-01-01`;
  const days = RANGES[range].days;
  if (!days) return null;
  const from = new Date(today.getTime() - days * 86_400_000);
  return from.toISOString().slice(0, 10);
}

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

const columns: ColumnDef<ActivityListItem>[] = [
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

const NUMERIC = new Set([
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
const DEFAULT_HIDDEN: VisibilityState = { gap: false, maxHr: false, cadence: false, te: false, calories: false };

function Totals({ rows }: { rows: ActivityListItem[] }) {
  const sum = (pick: (a: ActivityListItem) => number | null) => rows.reduce((total, a) => total + (pick(a) ?? 0), 0);
  const stats = [
    ["Activities", String(rows.length)],
    ["Distance", formatDistance(sum((a) => a.distanceM))],
    ["Time", formatHours(sum((a) => a.movingS ?? a.durationS))],
    [
      "Elevation",
      formatNumber(
        sum((a) => a.elevGainM),
        0,
        " m",
      ),
    ],
    [
      "Training load",
      formatNumber(
        sum((a) => a.trainingLoad),
        0,
      ),
    ],
  ];
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
      {stats.map(([label, value]) => (
        <div key={label}>
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ActivitiesExplorer() {
  const router = useRouter();
  const { data = [], isLoading } = useQuery({
    queryKey: ["activities"],
    queryFn: () => fetchJson<ActivityListItem[]>("/api/activities"),
  });

  const [search, setSearch] = useState("");
  const [sports, setSports] = useState<Sport[]>([]);
  const [range, setRange] = useState<Range>("all");
  const [sorting, setSorting] = useState<SortingState>([{ id: "date", desc: true }]);
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [columnVisibility, setColumnVisibility] = useLocalStorage<VisibilityState>(
    "activities.columns",
    DEFAULT_HIDDEN,
  );

  const counts = useMemo(() => {
    const byS = new Map<Sport, number>();
    for (const a of data) byS.set(a.sport, (byS.get(a.sport) ?? 0) + 1);
    return byS;
  }, [data]);

  const filtered = useMemo(() => {
    const from = rangeStart(range);
    const needle = search.trim().toLowerCase();
    return data.filter(
      (a) =>
        (!sports.length || sports.includes(a.sport)) &&
        (!from || a.startLocal >= from) &&
        (!needle ||
          [a.name, a.locationName, a.typeKey, a.note, a.padelPartner, a.padelOpponents]
            .join(" ")
            .toLowerCase()
            .includes(needle)),
    );
  }, [data, sports, range, search]);

  // React Compiler is not enabled; TanStack Table v8 is simply not memoization-safe.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: filtered,
    columns,
    state: { sorting, rowSelection, columnVisibility },
    getRowId: (a) => String(a.id),
    onSortingChange: setSorting,
    onRowSelectionChange: setRowSelection,
    onColumnVisibilityChange: (updater) =>
      setColumnVisibility(typeof updater === "function" ? updater(columnVisibility) : updater),
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    enableMultiRowSelection: true,
  });

  // Selection survives filtering, so compare from the selection state rather than visible rows.
  const selectedIds = Object.keys(rowSelection).filter((id) => rowSelection[id]);
  const toggleSport = (sport: Sport) =>
    setSports((current) => (current.includes(sport) ? current.filter((s) => s !== sport) : [...current, sport]));

  return (
    <>
      <PageHeader title="Activities" description={`${data.length} activities synced from Garmin Connect`}>
        <Tooltip>
          <TooltipTrigger asChild>
            <span>
              <Button
                size="sm"
                disabled={selectedIds.length < 2}
                onClick={() => router.push(`/compare?ids=${selectedIds.join(",")}`)}
              >
                <GitCompareArrows />
                Compare{selectedIds.length ? ` (${selectedIds.length})` : ""}
              </Button>
            </span>
          </TooltipTrigger>
          <TooltipContent>Tick 2–{MAX_COMPARE} activities to compare them</TooltipContent>
        </Tooltip>
      </PageHeader>

      <div className="flex flex-col gap-4 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search name, place or notes"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="pl-8"
            />
          </div>
          <Select value={range} onValueChange={(value) => setRange(value as Range)}>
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
                onClick={() => toggleSport(sport)}
                className={active ? "ring-1 ring-ring/40" : undefined}
              >
                <SportIcon sport={sport} />
                {SPORT_LABELS[sport]}
                <span className="text-muted-foreground tabular-nums">{counts.get(sport)}</span>
              </Button>
            );
          })}
          {sports.length > 0 && (
            <Button size="sm" variant="ghost" onClick={() => setSports([])}>
              Clear
            </Button>
          )}
        </div>

        <Totals rows={filtered} />

        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              {table.getHeaderGroups().map((group) => (
                <TableRow key={group.id}>
                  {group.headers.map((header) => {
                    const sorted = header.column.getIsSorted();
                    return (
                      <TableHead
                        key={header.id}
                        className={NUMERIC.has(header.column.id) ? "text-right" : undefined}
                        aria-sort={sorted ? (sorted === "asc" ? "ascending" : "descending") : undefined}
                      >
                        {header.column.getCanSort() ? (
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 whitespace-nowrap hover:text-foreground"
                            onClick={header.column.getToggleSortingHandler()}
                          >
                            {flexRender(header.column.columnDef.header, header.getContext())}
                            {sorted === "asc" && <ArrowUp className="size-3.5" />}
                            {sorted === "desc" && <ArrowDown className="size-3.5" />}
                          </button>
                        ) : (
                          flexRender(header.column.columnDef.header, header.getContext())
                        )}
                      </TableHead>
                    );
                  })}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {isLoading &&
                Array.from({ length: 8 }, (_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={table.getVisibleLeafColumns().length}>
                      <Skeleton className="h-6 w-full" />
                    </TableCell>
                  </TableRow>
                ))}
              {!isLoading && table.getRowModel().rows.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={table.getVisibleLeafColumns().length}
                    className="h-24 text-center text-muted-foreground"
                  >
                    {data.length
                      ? "No activities match these filters."
                      : "No activities yet. Run a sync from the sidebar."}
                  </TableCell>
                </TableRow>
              )}
              {table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  data-state={row.getIsSelected() ? "selected" : undefined}
                  className="cursor-pointer"
                  onClick={() => router.push(`/activities/${row.original.id}`)}
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell
                      key={cell.id}
                      className={NUMERIC.has(cell.column.id) ? "text-right whitespace-nowrap" : undefined}
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </>
  );
}
