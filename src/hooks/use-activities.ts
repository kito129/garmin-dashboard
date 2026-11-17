import { queryOptions, useQuery } from "@tanstack/react-query";
import { fetchJson } from "@/lib/api";
import type { ActivityListItem } from "@/lib/contract/activities";

export const activityKeys = { all: ["activities"] as const };

export const activitiesQuery = () =>
  queryOptions({ queryKey: activityKeys.all, queryFn: () => fetchJson<ActivityListItem[]>("/api/activities") });

// Shared query keys so pages and dashboard widgets reuse the same cached data.
export function useActivities() {
  return useQuery(activitiesQuery());
}
