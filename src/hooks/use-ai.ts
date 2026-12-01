import { queryOptions, useMutation, useQuery } from "@tanstack/react-query";
import type { AiStatus } from "@/lib/contract/ai";
import { fetchJson } from "@/lib/api";

export const aiKeys = { all: ["ai-status"] as const };

export const aiStatusQuery = () =>
  queryOptions({ queryKey: aiKeys.all, queryFn: () => fetchJson<AiStatus>("/api/ai/status"), staleTime: 30_000 });

// Whether Ollama is up and what the configured model can do; every AI control reads this.
export function useAiStatus() {
  return useQuery(aiStatusQuery());
}

export function useAiTest() {
  return useMutation({ mutationFn: () => fetchJson<{ ms: number; text: string }>("/api/ai/test", { method: "POST" }) });
}
