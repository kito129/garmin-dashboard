import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { GOAL_COMPARISON_KEY, invalidatePlanning, planKeys } from "@/hooks/use-plans";
import { fetchJson } from "@/lib/api";
import { todayLocal } from "@/lib/dates";
import type { GoalInput } from "@/lib/contract/plans";
import type { GoalComparison } from "@/lib/training/goal-reference";

// A goal against the earlier edition of its event, or the best similar race.
export function useGoalComparison(goalId: number) {
  const today = todayLocal();
  return useQuery({
    queryKey: [...GOAL_COMPARISON_KEY, goalId, today],
    queryFn: () => fetchJson<GoalComparison>(`/api/goals/${goalId}/comparison?today=${today}`),
  });
}

// Adds a goal, or edits `goalId`.
export function useSaveGoal(goalId: number | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (goal: GoalInput) =>
      fetchJson(goalId !== undefined ? `/api/goals/${goalId}` : "/api/goals", {
        method: goalId !== undefined ? "PATCH" : "POST",
        body: JSON.stringify(goal),
      }),
    onSuccess: () => invalidatePlanning(queryClient),
  });
}

export function useDeleteGoal(goalId: number | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => fetchJson(`/api/goals/${goalId!}`, { method: "DELETE" }),
    // The goal list goes first so the deleted goal's card unmounts; otherwise its comparison refetches into a 404.
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: planKeys.all });
      queryClient.removeQueries({ queryKey: [...GOAL_COMPARISON_KEY, goalId] });
      invalidatePlanning(queryClient);
    },
  });
}

// Sets a goal's reference race or its result activity.
export function useSetGoalActivity(goalId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (patch: { referenceActivityId: number } | { resultActivityId: number }) =>
      fetchJson(`/api/goals/${goalId}`, { method: "PATCH", body: JSON.stringify(patch) }),
    onSuccess: () => invalidatePlanning(queryClient),
  });
}
