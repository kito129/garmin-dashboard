"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { RefreshCw } from "lucide-react";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ApiError, fetchJson } from "@/lib/api";
import type { SyncStatus } from "@/lib/sync/run";

export const SYNC_QUERY_KEY = ["sync"];

function summary(status: SyncStatus): string {
  const last = status.last;
  if (status.running) {
    const p = status.current?.progress;
    return p ? `Downloading FIT ${p.done}/${p.total}` : "Syncing activities…";
  }
  if (!last?.finishedAt) return "Never synced";
  if (last.error) return "Last sync failed";
  return `Synced ${formatDistanceToNow(last.finishedAt, { addSuffix: true })}`;
}

export function SyncStatusButton() {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: SYNC_QUERY_KEY,
    queryFn: () => fetchJson<SyncStatus>("/api/sync"),
    refetchInterval: (query) => (query.state.data?.running ? 1500 : 60_000),
    staleTime: 0,
  });
  const sync = useMutation({
    mutationFn: () => fetchJson<SyncStatus>("/api/sync", { method: "POST" }),
    onSuccess: (status) => queryClient.setQueryData(SYNC_QUERY_KEY, status),
    meta: { toast: false },
    onError: (error) => {
      if (error instanceof ApiError && error.code === "busy") {
        toast.info("A sync is already running");
        void queryClient.invalidateQueries({ queryKey: SYNC_QUERY_KEY });
      } else toast.error(`Sync failed to start: ${error.message}`);
    },
  });

  // When a sync finishes, report it and refresh every view that reads synced data.
  const wasRunning = useRef(false);
  useEffect(() => {
    if (!data) return;
    if (wasRunning.current && !data.running) {
      const last = data.last;
      if (last?.error) toast.error(`Sync failed: ${last.error}`);
      else if (last) {
        const created = last.activities?.created ?? 0;
        toast.success(created ? `Synced ${created} new ${created === 1 ? "activity" : "activities"}` : "Up to date");
      }
      void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== SYNC_QUERY_KEY[0] });
    }
    wasRunning.current = data.running;
  }, [data, queryClient]);

  const running = data?.running || sync.isPending;

  return (
    <div className="flex flex-col gap-1.5 px-2 group-data-[collapsible=icon]:hidden">
      <Button variant="outline" size="sm" onClick={() => sync.mutate()} disabled={running}>
        <RefreshCw className={running ? "animate-spin" : undefined} />
        {running ? "Syncing…" : "Sync now"}
      </Button>
      <p className={`text-xs ${data?.last?.error && !running ? "text-destructive" : "text-muted-foreground"}`}>
        {data ? summary(data) : " "}
      </p>
    </div>
  );
}
