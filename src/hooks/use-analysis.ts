import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { fetchJson } from "@/lib/api";
import type { AnalysisParams, RangeParams, RunAnalysis, RunFieldKey, ScatterData } from "@/lib/contract/analysis";
import { settingKeys, type SettingValue } from "./use-settings";

// Under "activities" so a note or padel save, which refreshes every activity query, refreshes these too.
export const analysisKeys = { all: ["activities", "analysis"] as const };

// Without `from` the server starts at the earliest run. A new range or filter keeps the old charts on screen
// until the new ones arrive.
export const analysisQuery = (params: AnalysisParams) =>
  queryOptions({
    queryKey: [...analysisKeys.all, params] as const,
    queryFn: () => {
      const query = new URLSearchParams({
        to: params.to,
        run: params.run,
        excludeShort: String(params.excludeShort),
        binKm: String(params.binKm),
      });
      if (params.from) query.set("from", params.from);
      return fetchJson<RunAnalysis>(`/api/analysis?${query}`);
    },
    placeholderData: (previous) => previous,
  });

// One x field against one or two y fields, for the current range and filters.
export const scatterQuery = ({
  x,
  ys,
  easyOnly = false,
  ...params
}: RangeParams & { x: RunFieldKey; ys: RunFieldKey[]; easyOnly?: boolean }) =>
  queryOptions({
    queryKey: [...analysisKeys.all, "scatter", params, x, ys, easyOnly] as const,
    queryFn: () => {
      const query = new URLSearchParams({
        to: params.to,
        run: params.run,
        excludeShort: String(params.excludeShort),
        x,
        y: ys.join(","),
      });
      if (params.from) query.set("from", params.from);
      if (easyOnly) query.set("easyOnly", "true");
      return fetchJson<ScatterData>(`/api/analysis/scatter?${query}`);
    },
    placeholderData: (previous) => previous,
  });

// The yearly km goal feeds the goal card, so a save refreshes the analysis from here and not from a
// per-call `mutate` callback, which is skipped once the card unmounts.
export function useSaveYearlyGoal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (km: number) =>
      fetchJson<SettingValue>("/api/settings/training.yearlyKm", {
        method: "PUT",
        body: JSON.stringify({ value: { km } }),
      }),
    onSuccess: (saved) => {
      queryClient.setQueryData<SettingValue>(settingKeys.detail("training.yearlyKm"), saved);
      void queryClient.invalidateQueries({ queryKey: analysisKeys.all });
    },
  });
}
