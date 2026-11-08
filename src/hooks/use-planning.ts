import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchJson } from "@/lib/api";
import { todayLocal } from "@/lib/dates";
import type { GenerationState } from "@/lib/ai/plan-generator";
import type { PlanningOverview, PlanWeek } from "@/lib/queries/planning";
import type { InjuryOverview } from "@/lib/queries/injuries";
import type { GoalComparison } from "@/lib/training/goal-reference";
import type { PlanSummary } from "@/lib/training/plan-summary";

export const PLANNING_KEY = ["planning"];
export const PLAN_WEEK_KEY = ["plan-week"];
export const PLAN_PROJECTION_KEY = ["plan-projection"];
export const PLAN_SUMMARY_KEY = ["plan-summary"];
export const GOAL_COMPARISON_KEY = ["goal-comparison"];
export const INJURIES_KEY = ["injuries"];

const STALE_JOB_MS = 3 * 60_000;

// An AI generation still running (its heartbeat is recent; older means the job died).
export function isGenerating(generation: unknown): boolean {
  const g = generation as GenerationState | null;
  return g?.status === "running" && Date.now() - g.heartbeat < STALE_JOB_MS;
}

// Plans, the active one and goals; polled while the AI coach is writing a plan.
export function usePlanning() {
  return useQuery({
    queryKey: PLANNING_KEY,
    queryFn: () => fetchJson<PlanningOverview>("/api/plans"),
    refetchInterval: (query) => (query.state.data?.plans.some((p) => isGenerating(p.generation)) ? 4_000 : false),
  });
}

export function usePlanWeek(planId: number | null, weekStart: string) {
  return useQuery({
    queryKey: [...PLAN_WEEK_KEY, planId, weekStart],
    queryFn: () => fetchJson<PlanWeek>(`/api/plans/${planId}/week?start=${weekStart}&today=${todayLocal()}`),
    enabled: planId !== null,
    placeholderData: (previous) => previous,
  });
}

// The whole plan, week by week. "Today" is in the key so it refetches when the day changes.
export function usePlanSummary(planId: number) {
  const today = todayLocal();
  return useQuery({
    queryKey: [...PLAN_SUMMARY_KEY, planId, today],
    queryFn: () => fetchJson<PlanSummary>(`/api/plans/${planId}/summary?today=${today}`),
  });
}

// A goal against the earlier edition of its event, or the best similar race.
export function useGoalComparison(goalId: number) {
  const today = todayLocal();
  return useQuery({
    queryKey: [...GOAL_COMPARISON_KEY, goalId, today],
    queryFn: () => fetchJson<GoalComparison>(`/api/goals/${goalId}/comparison?today=${today}`),
  });
}

// Injuries, their pain logs and the risk signals against the limits that apply.
export function useInjuries() {
  const today = todayLocal();
  return useQuery({
    queryKey: [...INJURIES_KEY, today],
    queryFn: () => fetchJson<InjuryOverview>(`/api/injuries?today=${today}`),
  });
}

// After any change to plans, goals or workouts.
export function useRefreshPlanning() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: PLANNING_KEY });
    void queryClient.invalidateQueries({ queryKey: PLAN_WEEK_KEY });
    void queryClient.invalidateQueries({ queryKey: PLAN_PROJECTION_KEY });
    void queryClient.invalidateQueries({ queryKey: PLAN_SUMMARY_KEY });
    void queryClient.invalidateQueries({ queryKey: GOAL_COMPARISON_KEY });
    void queryClient.invalidateQueries({ queryKey: INJURIES_KEY });
  };
}
