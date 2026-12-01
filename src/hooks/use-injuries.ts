import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { INJURIES_KEY, invalidatePlanning } from "@/hooks/use-plans";
import { fetchJson } from "@/lib/api";
import { todayLocal } from "@/lib/dates";
import type { InjuryInput, PainInput } from "@/lib/contract/injuries";
import type { InjuryOverview } from "@/lib/contract/injuries";

// Injuries, their pain logs and the risk signals against the limits that apply.
export function useInjuries() {
  const today = todayLocal();
  return useQuery({
    queryKey: [...INJURIES_KEY, today],
    queryFn: () => fetchJson<InjuryOverview>(`/api/injuries?today=${today}`),
  });
}

// Adds an injury, or edits `injuryId`.
export function useSaveInjury(injuryId: number | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (injury: InjuryInput) =>
      fetchJson(injuryId !== undefined ? `/api/injuries/${injuryId}` : "/api/injuries", {
        method: injuryId !== undefined ? "PATCH" : "POST",
        body: JSON.stringify(injury),
      }),
    onSuccess: () => invalidatePlanning(queryClient),
  });
}

export function useDeleteInjury(injuryId: number | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => fetchJson(`/api/injuries/${injuryId!}`, { method: "DELETE" }),
    onSuccess: () => invalidatePlanning(queryClient),
  });
}

export function useLogPain(injuryId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (pain: PainInput) =>
      fetchJson(`/api/injuries/${injuryId}/pain`, { method: "POST", body: JSON.stringify(pain) }),
    onSuccess: () => invalidatePlanning(queryClient),
  });
}
