"use client";

import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  type RowSelectionState,
  type SortingState,
  type VisibilityState,
  useReactTable,
} from "@tanstack/react-table";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, GitCompareArrows, SearchX } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { searchQuery } from "@/hooks/use-activities";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { errorToast } from "@/lib/api";
import { todayLocal } from "@/lib/dates";
import { MAX_COMPARE } from "@/lib/metrics/compare";
import { type ExplorerRange, explorerRangeStart } from "@/lib/metrics/range";
import type { Sport } from "@/lib/metrics/sport";
import { columns, DEFAULT_HIDDEN, NUMERIC } from "./activities-columns";
import { ActivitiesFilters } from "./activities-filters";
import { Totals } from "./activities-totals";

export function ActivitiesExplorer() {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [sports, setSports] = useState<Sport[]>([]);
  const [range, setRange] = useState<ExplorerRange>("all");
  const [sorting, setSorting] = useState<SortingState>([{ id: "date", desc: true }]);
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [columnVisibility, setColumnVisibility] = useLocalStorage<VisibilityState>(
    "activities.columns",
    DEFAULT_HIDDEN,
  );

  // Only the debounced text reaches the query key, so typing sends one request per pause.
  const text = useDebouncedValue(search.trim(), 250);
  const { data, error, isLoading, isPlaceholderData } = useQuery(
    searchQuery({ sports, from: explorerRangeStart(range, todayLocal()), q: text, textAll: true, limit: null }),
  );
  const rows = data?.rows ?? [];
  const counts = data?.counts ?? {};
  // Every synced activity, whatever the filters: the counts per sport cover the whole history.
  const synced = Object.values(counts).reduce((sum, n) => sum + (n ?? 0), 0);

  // React Compiler is not enabled; TanStack Table v8 is simply not memoization-safe.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: rows,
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
      <PageHeader title="Activities" description={`${synced} activities synced from Garmin Connect`}>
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
        />

        {error && data === undefined ? (
          <EmptyState icon={SearchX} title="Could not load the activities">
            {errorToast(error).message}
          </EmptyState>
        ) : (
          <div
            className={
              isPlaceholderData
                ? "flex flex-col gap-4 opacity-60 transition-opacity"
                : "flex flex-col gap-4 transition-opacity"
            }
          >
            {data && <Totals totals={data.totals} />}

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
                        {synced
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
        )}
      </div>
    </>
  );
}
