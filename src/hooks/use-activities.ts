import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchJson, retryUnless404 } from "@/lib/api";
import type { ActivityListItem, ActivityView } from "@/lib/contract/activities";
import type { PadelSet } from "@/lib/metrics/padel";

export const activityKeys = { all: ["activities"] as const, detail: (id: number) => ["activities", id] as const };

export const activitiesQuery = () =>
  queryOptions({ queryKey: activityKeys.all, queryFn: () => fetchJson<ActivityListItem[]>("/api/activities") });

export const activityQuery = (id: number) =>
  queryOptions({
    queryKey: activityKeys.detail(id),
    queryFn: () => fetchJson<ActivityView>(`/api/activities/${id}`),
    retry: retryUnless404,
  });

// Shared query keys so pages and dashboard widgets reuse the same cached data.
export function useActivities() {
  return useQuery(activitiesQuery());
}

// A note or score also shows in the activity list, so a save refreshes every activity query.
function useInvalidateActivities() {
  const queryClient = useQueryClient();
  return () => void queryClient.invalidateQueries({ queryKey: activityKeys.all });
}

// Callers pass their own onError: the toast is off so the text can say what failed.
export function useSaveNote(activityId: number) {
  const invalidate = useInvalidateActivities();
  return useMutation({
    mutationFn: (text: string) =>
      fetchJson(`/api/activities/${activityId}/note`, { method: "PUT", body: JSON.stringify({ text }) }),
    meta: { toast: false },
    onSuccess: invalidate,
  });
}

// Callers pass their own onError: the toast is off so the text can say what failed.
export function useSavePadel(activityId: number) {
  const invalidate = useInvalidateActivities();
  return useMutation({
    mutationFn: (match: { sets: PadelSet[]; partner: string; opponents: string }) =>
      fetchJson(`/api/activities/${activityId}/padel`, { method: "PUT", body: JSON.stringify(match) }),
    meta: { toast: false },
    onSuccess: invalidate,
  });
}

export function useDeletePadel(activityId: number) {
  const invalidate = useInvalidateActivities();
  return useMutation({
    mutationFn: () => fetchJson(`/api/activities/${activityId}/padel`, { method: "DELETE" }),
    onSuccess: invalidate,
  });
}
