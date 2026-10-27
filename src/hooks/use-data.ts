import { useQuery } from "@tanstack/react-query";
import type { AiStatus } from "@/lib/ai/status";
import { fetchJson } from "@/lib/api";
import type { ActivityListItem } from "@/lib/queries/activities";
import type { HealthDay } from "@/lib/queries/health";
import type { FitnessSnapshot } from "@/lib/training/fitness";

export const AI_STATUS_KEY = ["ai-status"];

// Whether Ollama is up and what the configured model can do; every AI control reads this.
export function useAiStatus() {
  return useQuery({ queryKey: AI_STATUS_KEY, queryFn: () => fetchJson<AiStatus>("/api/ai/status"), staleTime: 30_000 });
}

// Shared query keys so pages and dashboard widgets reuse the same cached data.
export function useActivities() {
  return useQuery({ queryKey: ["activities"], queryFn: () => fetchJson<ActivityListItem[]>("/api/activities") });
}

export function useHealth(days: number) {
  return useQuery({
    queryKey: ["health", String(days)],
    queryFn: () => fetchJson<HealthDay[]>(`/api/health?days=${days}`),
    placeholderData: (previous) => previous,
  });
}

export const FITNESS_KEY = ["fitness"];

// VDOT, paces, zones, volumes and load as of today, computed on the server.
export function useFitness() {
  return useQuery({ queryKey: FITNESS_KEY, queryFn: () => fetchJson<FitnessSnapshot>("/api/training/fitness") });
}
