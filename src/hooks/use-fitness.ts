import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { z } from "zod";
import { fetchJson } from "@/lib/api";
import type { SETTING_SCHEMAS } from "@/lib/contract/settings";
import type { FitnessSnapshot } from "@/lib/training/fitness";

export const fitnessKeys = { all: ["fitness"] as const };

export const fitnessQuery = () =>
  queryOptions({ queryKey: fitnessKeys.all, queryFn: () => fetchJson<FitnessSnapshot>("/api/training/fitness") });

// VDOT, paces, zones, volumes and load as of today, computed on the server.
export function useFitness() {
  return useQuery(fitnessQuery());
}

export function useSetVdot() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: z.input<(typeof SETTING_SCHEMAS)["training.vdot"]>) =>
      fetchJson("/api/settings/training.vdot", { method: "PUT", body: JSON.stringify({ value: vars }) }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: fitnessKeys.all }),
  });
}

export function useClearVdot() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => fetchJson("/api/settings/training.vdot", { method: "DELETE" }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: fitnessKeys.all }),
  });
}
