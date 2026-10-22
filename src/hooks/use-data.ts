import { useQuery } from "@tanstack/react-query";
import { getJson } from "@/lib/api";
import type { ActivityListItem } from "@/lib/queries/activities";
import type { HealthDay } from "@/lib/queries/health";

// Shared query keys so pages and dashboard widgets reuse the same cached data.
export function useActivities() {
  return useQuery({ queryKey: ["activities"], queryFn: () => getJson<ActivityListItem[]>("/api/activities") });
}

export function useHealth(days: number) {
  return useQuery({
    queryKey: ["health", String(days)],
    queryFn: () => getJson<HealthDay[]>(`/api/health?days=${days}`),
    placeholderData: (previous) => previous,
  });
}
