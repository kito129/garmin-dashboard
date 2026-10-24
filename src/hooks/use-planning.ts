import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getJson } from "@/lib/api";
import { todayLocal } from "@/lib/dates";
import type { PlanningOverview, PlanWeek } from "@/lib/queries/planning";

export const PLANNING_KEY = ["planning"];
export const PLAN_WEEK_KEY = ["plan-week"];
export const PLAN_PROJECTION_KEY = ["plan-projection"];

// Plans, the active one and goals.
export function usePlanning() {
  return useQuery({ queryKey: PLANNING_KEY, queryFn: () => getJson<PlanningOverview>("/api/plans") });
}

export function usePlanWeek(planId: number | null, weekStart: string) {
  return useQuery({
    queryKey: [...PLAN_WEEK_KEY, planId, weekStart],
    queryFn: () => getJson<PlanWeek>(`/api/plans/${planId}/week?start=${weekStart}&today=${todayLocal()}`),
    enabled: planId !== null,
    placeholderData: (previous) => previous,
  });
}

// After any change to plans, goals or workouts.
export function useRefreshPlanning() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: PLANNING_KEY });
    void queryClient.invalidateQueries({ queryKey: PLAN_WEEK_KEY });
    void queryClient.invalidateQueries({ queryKey: PLAN_PROJECTION_KEY });
  };
}
