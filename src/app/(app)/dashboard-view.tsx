"use client";

import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, CircleAlert, GripVertical, Plus, RotateCcw, Settings2, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import ReactGridLayout, { type Layout, useContainerWidth } from "react-grid-layout";
import { toast } from "sonner";
import { WIDGETS } from "@/components/dashboard/registry";
import { PageHeader } from "@/components/page-header";
import { SYNC_QUERY_KEY } from "@/components/sync-status";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useIsMobile } from "@/hooks/use-mobile";
import { fetchJson } from "@/lib/api";
import type { SyncStatus } from "@/lib/sync/run";
import {
  DEFAULT_LAYOUT,
  DEFAULT_SIZE,
  GRID_COLS,
  type DashboardItem,
  MIN_SIZE,
  nextId,
  sanitizeLayout,
  WIDGET_TYPES,
  type WidgetType,
} from "@/lib/dashboard-layout";

const ROW_HEIGHT = 56;
const MARGIN = 16;
const CHROME = 64; // widget header plus body padding

const SETTING_URL = "/api/settings/dashboard.layout";
const QUERY_KEY = ["settings", "dashboard.layout"];

// Height in pixels available to a widget's chart for a given number of grid rows.
const chartHeight = (rows: number) => rows * ROW_HEIGHT + (rows - 1) * MARGIN - CHROME;

function Widget({ item, editing, onRemove }: { item: DashboardItem; editing: boolean; onRemove: () => void }) {
  const definition = WIDGETS[item.type];
  const Component = definition.component;
  return (
    <section className="flex h-full flex-col overflow-hidden rounded-lg border bg-card" aria-label={definition.title}>
      <header
        className={`flex h-10 shrink-0 items-center gap-1 px-4 pt-2 ${editing ? "widget-drag cursor-move" : ""}`}
        title={editing ? "Drag to move" : undefined}
      >
        {editing && <GripVertical className="-ml-2 size-4 text-muted-foreground" aria-hidden />}
        <h2 className="flex-1 truncate text-sm font-semibold">{definition.title}</h2>
        {editing ? (
          <Button
            size="icon"
            variant="ghost"
            className="size-7"
            onClick={onRemove}
            aria-label={`Remove ${definition.title}`}
          >
            <X />
          </Button>
        ) : (
          definition.href && (
            <Link
              href={definition.href}
              className="text-muted-foreground hover:text-foreground"
              aria-label={`Open ${definition.title}`}
            >
              <ArrowUpRight className="size-4" />
            </Link>
          )
        )}
      </header>
      <div className={`min-h-0 flex-1 overflow-auto px-4 pb-3 ${editing ? "pointer-events-none select-none" : ""}`}>
        <Component chartHeight={chartHeight(item.h)} />
      </div>
    </section>
  );
}

function AddWidgetMenu({ items, onAdd }: { items: DashboardItem[]; onAdd: (type: WidgetType) => void }) {
  const used = new Set(items.map((it) => it.type));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="outline">
          <Plus />
          Add widget
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel>Widgets</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {WIDGET_TYPES.map((type) => (
          <DropdownMenuItem key={type} onSelect={() => onAdd(type)} className="flex flex-col items-start gap-0">
            <span className="font-medium">
              {WIDGETS[type].title}
              {used.has(type) && <span className="ml-1 text-xs text-muted-foreground">(on the dashboard)</span>}
            </span>
            <span className="text-xs text-muted-foreground">{WIDGETS[type].description}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// Shown when the last sync failed because Garmin rejected the API key (expired or revoked).
function KeyProblem() {
  const { data } = useQuery({ queryKey: SYNC_QUERY_KEY, queryFn: () => fetchJson<SyncStatus>("/api/sync") });
  if (!data?.last?.error || !/Token request failed with (401|403)/.test(data.last.error)) return null;
  return (
    <Alert variant="destructive" className="mb-4">
      <CircleAlert />
      <AlertTitle>Garmin rejected the API key</AlertTitle>
      <AlertDescription>
        It has probably expired or been revoked, so new data is not syncing.{" "}
        <Link href="/settings" className="underline">
          See how to create a new key
        </Link>
        .
      </AlertDescription>
    </Alert>
  );
}

export function DashboardView() {
  const queryClient = useQueryClient();
  const isMobile = useIsMobile();
  const { width, containerRef, mounted } = useContainerWidth();
  const { data: saved, isLoading } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: async () => sanitizeLayout((await fetchJson<{ value: unknown }>(SETTING_URL)).value),
  });
  const [draft, setDraft] = useState<DashboardItem[] | null>(null);
  const editing = draft !== null;
  const items = draft ?? saved ?? DEFAULT_LAYOUT;

  const save = useMutation({
    mutationFn: (layout: DashboardItem[] | null) =>
      fetchJson(
        SETTING_URL,
        layout ? { method: "PUT", body: JSON.stringify({ value: layout }) } : { method: "DELETE" },
      ),
    meta: { toast: false },
    onSuccess: (_, layout) => {
      queryClient.setQueryData(QUERY_KEY, layout);
      setDraft(null);
      toast.success("Dashboard saved");
    },
    onError: (error) => toast.error(`Could not save the dashboard: ${error.message}`),
  });

  const onLayoutChange = (layout: Layout) => {
    if (!draft) return;
    const byId = new Map(layout.map((l) => [l.i, l]));
    setDraft(draft.map((it) => ({ ...it, ...pick(byId.get(it.i)) })));
  };

  const add = (type: WidgetType) => {
    const base = draft ?? items;
    // Infinity-like y puts the new widget at the bottom; the grid compacts it upwards.
    setDraft([...base, { i: nextId(base, type), type, x: 0, y: 1000, ...DEFAULT_SIZE[type] }]);
  };

  const ordered = [...items].sort((a, b) => a.y - b.y || a.x - b.x);

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={editing ? "Drag widgets by their title, resize from the corner" : undefined}
      >
        {editing ? (
          <>
            <AddWidgetMenu items={items} onAdd={add} />
            <Button size="sm" variant="ghost" onClick={() => setDraft(DEFAULT_LAYOUT)}>
              <RotateCcw />
              Reset
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
              Cancel
            </Button>
            <Button size="sm" onClick={() => save.mutate(draft)} disabled={save.isPending}>
              Done
            </Button>
          </>
        ) : (
          !isMobile && (
            <Button size="sm" variant="outline" onClick={() => setDraft(items)}>
              <Settings2 />
              Customize
            </Button>
          )
        )}
      </PageHeader>

      <div className="p-4" ref={containerRef}>
        <KeyProblem />
        {isLoading ? (
          <Skeleton className="h-96 w-full" />
        ) : isMobile ? (
          // Phones get a simple stack in layout order instead of a draggable grid.
          <div className="flex flex-col gap-4">
            {ordered.map((item) => (
              <div key={item.i} style={{ height: item.h * ROW_HEIGHT + (item.h - 1) * MARGIN }}>
                <Widget item={item} editing={false} onRemove={() => {}} />
              </div>
            ))}
          </div>
        ) : (
          mounted && (
            <ReactGridLayout
              width={width}
              layout={items.map((it) => ({ ...it, minW: MIN_SIZE[it.type].w, minH: MIN_SIZE[it.type].h }))}
              gridConfig={{
                cols: GRID_COLS,
                rowHeight: ROW_HEIGHT,
                margin: [MARGIN, MARGIN],
                containerPadding: [0, 0],
              }}
              dragConfig={{ enabled: editing, handle: ".widget-drag" }}
              resizeConfig={{ enabled: editing }}
              onLayoutChange={onLayoutChange}
            >
              {items.map((item) => (
                <div key={item.i}>
                  <Widget
                    item={item}
                    editing={editing}
                    onRemove={() => setDraft((current) => (current ?? items).filter((it) => it.i !== item.i))}
                  />
                </div>
              ))}
            </ReactGridLayout>
          )
        )}
      </div>
    </>
  );
}

function pick(l: { x: number; y: number; w: number; h: number } | undefined) {
  return l ? { x: l.x, y: l.y, w: l.w, h: l.h } : {};
}
