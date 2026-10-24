import { useQuery } from "@tanstack/react-query";
import type { AiStatus } from "@/lib/ai/status";
import { getJson } from "@/lib/api";
import type { ActivityListItem } from "@/lib/queries/activities";
import type { HealthDay } from "@/lib/queries/health";

export const AI_STATUS_KEY = ["ai-status"];

// Whether Ollama is up and what the configured model can do; every AI control reads this.
export function useAiStatus() {
  return useQuery({ queryKey: AI_STATUS_KEY, queryFn: () => getJson<AiStatus>("/api/ai/status"), staleTime: 30_000 });
}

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
