import { keepPreviousData, queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchJson, retryUnless404 } from "@/lib/api";
import type {
  ActivityListItem,
  ActivitySearchParams,
  ActivitySearchResult,
  ActivityView,
  ReferenceChoicesParams,
} from "@/lib/contract/activities";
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

// The query string documented on ActivitySearchResult; empty params are left out.
export function searchUrl(params: ActivitySearchParams): string {
  const query = new URLSearchParams();
  if (params.sports?.length) query.set("sports", params.sports.join(","));
  if (params.from) query.set("from", params.from);
  if (params.to) query.set("to", params.to);
  if (params.q) query.set("q", params.q);
  if (params.textAll) query.set("textAll", "true");
  if (params.similarTo !== undefined) query.set("similarTo", String(params.similarTo));
  if (params.limit !== undefined) query.set("limit", params.limit === null ? "none" : String(params.limit));
  return `/api/activities/search?${query}`;
}

// Under "activities" so a note or padel save refreshes the search too. A new filter keeps the old rows on
// screen until the new ones arrive.
export const searchQuery = (params: ActivitySearchParams) =>
  queryOptions({
    queryKey: [...activityKeys.all, "search", params] as const,
    queryFn: () => fetchJson<ActivitySearchResult>(searchUrl(params)),
    placeholderData: keepPreviousData,
  });

// The goal dialog's "Measured against" list. Under "activities" so a note or padel save refreshes it. Typing
// a distance keeps the old choices on screen until the new ones arrive.
export const referencesQuery = (params: ReferenceChoicesParams) =>
  queryOptions({
    queryKey: [...activityKeys.all, "references", params] as const,
    queryFn: () => {
      const query = new URLSearchParams({ sport: params.sport });
      if (params.distanceKm) query.set("distanceKm", String(params.distanceKm));
      if (params.before) query.set("before", params.before);
      if (params.includeId !== undefined) query.set("includeId", String(params.includeId));
      return fetchJson<ActivityListItem[]>(`/api/activities/references?${query}`);
    },
    placeholderData: keepPreviousData,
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
