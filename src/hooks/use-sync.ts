import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchJson } from "@/lib/api";
import type { SyncStatus } from "@/lib/contract/sync";

export const syncKeys = { all: ["sync"] as const };

export const syncQuery = () =>
  queryOptions({
    queryKey: syncKeys.all,
    queryFn: () => fetchJson<SyncStatus>("/api/sync"),
    refetchInterval: (query) => (query.state.data?.running ? 1500 : 60_000),
    staleTime: 0,
  });

export function useSync() {
  return useQuery(syncQuery());
}

// Starts a sync; `full` re-reads the whole history. Components pass the busy-state `onError` per call.
export function useStartSync() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (full?: boolean) =>
      fetchJson<SyncStatus & { started: boolean }>(
        "/api/sync",
        full === undefined ? { method: "POST" } : { method: "POST", body: JSON.stringify({ full }) },
      ),
    onSuccess: (status) => queryClient.setQueryData(syncKeys.all, status),
    meta: { toast: false },
  });
}
