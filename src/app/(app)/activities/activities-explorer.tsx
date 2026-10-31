"use client";

import { useQuery } from "@tanstack/react-query";
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  type RowSelectionState,
  type SortingState,
  type VisibilityState,
  useReactTable,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, GitCompareArrows } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { fetchJson } from "@/lib/api";
import { MAX_COMPARE } from "@/lib/metrics/compare";
import type { Sport } from "@/lib/metrics/sport";
import type { ActivityListItem } from "@/lib/queries/activities";
import { columns, DEFAULT_HIDDEN, NUMERIC } from "./activities-columns";
import { ActivitiesFilters, type Range, rangeStart } from "./activities-filters";
import { Totals } from "./activities-totals";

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
        <ActivitiesFilters
          search={search}
          onSearchChange={setSearch}
          range={range}
          onRangeChange={setRange}
          sports={sports}
          onToggleSport={toggleSport}
          onClearSports={() => setSports([])}
          counts={counts}
          table={table}
          columnVisibility={columnVisibility}
        />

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
                            className="hover:text-foreground inline-flex items-center gap-1 whitespace-nowrap"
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
                    className="text-muted-foreground h-24 text-center"
                  >
                    {data.length ? "No activities match these filters." : "No activities yet. Run a sync from the sidebar."}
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
