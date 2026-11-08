import { queryOptions, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { aiKeys } from "@/hooks/use-ai";
import { fetchJson } from "@/lib/api";
import { todayLocal } from "@/lib/dates";
import type { GenerationState } from "@/lib/ai/plan-generator";
import type { ReviewState } from "@/lib/ai/review";
import type { Plan, PlanInputs } from "@/lib/contract/plans";
import type { PlanningOverview, PlanProjection, PlanWeek } from "@/lib/queries/planning";
import type { InjuryOverview } from "@/lib/queries/injuries";
import type { GoalComparison } from "@/lib/training/goal-reference";
import type { PlanSkeleton } from "@/lib/training/skeleton";
import type { PlanSummary } from "@/lib/training/plan-summary";

export const planKeys = {
  all: ["planning"] as const,
  week: ["plan-week"] as const,
  projection: ["plan-projection"] as const,
  summary: ["plan-summary"] as const,
  review: (planId: number, weekStart: string) => ["plan-review", planId, weekStart] as const,
  suggest: ["plan-suggest"] as const,
};
export const PLAN_PROJECTION_KEY = planKeys.projection;
export const GOAL_COMPARISON_KEY = ["goal-comparison"];
export const INJURIES_KEY = ["injuries"];

const STALE_JOB_MS = 3 * 60_000;

// An AI generation still running (its heartbeat is recent; older means the job died).
export function isGenerating(generation: unknown): boolean {
  const g = generation as GenerationState | null;
  return g?.status === "running" && Date.now() - g.heartbeat < STALE_JOB_MS;
}

// Plans, the active one and goals; polled while the AI coach is writing a plan.
export const planningQuery = () =>
  queryOptions({
    queryKey: planKeys.all,
    queryFn: () => fetchJson<PlanningOverview>("/api/plans"),
    refetchInterval: (query) => (query.state.data?.plans.some((p) => isGenerating(p.generation)) ? 4_000 : false),
  });

export function usePlanning() {
  return useQuery(planningQuery());
}

export const planWeekQuery = (planId: number | null, weekStart: string) =>
  queryOptions({
    queryKey: [...planKeys.week, planId, weekStart],
    queryFn: () => fetchJson<PlanWeek>(`/api/plans/${planId}/week?start=${weekStart}&today=${todayLocal()}`),
    enabled: planId !== null,
    placeholderData: (previous) => previous,
  });

export function usePlanWeek(planId: number | null, weekStart: string) {
  return useQuery(planWeekQuery(planId, weekStart));
}

// The whole plan, week by week. "Today" is in the key so it refetches when the day changes.
export const planSummaryQuery = (planId: number) => {
  const today = todayLocal();
  return queryOptions({
    queryKey: [...planKeys.summary, planId, today],
    queryFn: () => fetchJson<PlanSummary>(`/api/plans/${planId}/summary?today=${today}`),
  });
};

export function usePlanSummary(planId: number) {
  return useQuery(planSummaryQuery(planId));
}

// Fitness, fatigue and form so far and as the plan would take them.
export const planProjectionQuery = (planId: number) => {
  const today = todayLocal();
  return queryOptions({
    queryKey: [...planKeys.projection, planId, today],
    queryFn: () => fetchJson<PlanProjection>(`/api/plans/${planId}/projection?today=${today}`),
  });
};

export function usePlanProjection(planId: number) {
  return useQuery(planProjectionQuery(planId));
}

export const planSuggestQuery = () =>
  queryOptions({ queryKey: planKeys.suggest, queryFn: () => fetchJson<PlanInputs>("/api/plans/suggest") });

export function usePlanSuggestion() {
  return useQuery(planSuggestQuery());
}

// The coach's look back at a week; polled while the review is being written.
export const planReviewQuery = (planId: number, weekStart: string) =>
  queryOptions({
    queryKey: planKeys.review(planId, weekStart),
    queryFn: () => fetchJson<ReviewState>(`/api/plans/${planId}/review?week=${weekStart}`),
    refetchInterval: (query) => (query.state.data?.running ? 3_000 : false),
  });

export function usePlanReview(planId: number, weekStart: string) {
  return useQuery(planReviewQuery(planId, weekStart));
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

export function invalidatePlanning(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: planKeys.all });
  void queryClient.invalidateQueries({ queryKey: planKeys.week });
  void queryClient.invalidateQueries({ queryKey: planKeys.projection });
  void queryClient.invalidateQueries({ queryKey: planKeys.summary });
  void queryClient.invalidateQueries({ queryKey: GOAL_COMPARISON_KEY });
  void queryClient.invalidateQueries({ queryKey: INJURIES_KEY });
}

// After any change to plans, goals or workouts.
export function useRefreshPlanning() {
  const queryClient = useQueryClient();
  return () => invalidatePlanning(queryClient);
}

export type NewPlan = { name: string; goalId: number | null; startDate: string; endDate: string; activate: boolean };

// An empty plan; workouts are added day by day.
export function useCreatePlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (plan: NewPlan) => fetchJson<Plan>("/api/plans", { method: "POST", body: JSON.stringify(plan) }),
    onSuccess: () => invalidatePlanning(queryClient),
  });
}

export type PlanAction = "activate" | "archive" | "delete";

export function useChangePlanStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: number; action: PlanAction }) =>
      action === "delete"
        ? fetchJson(`/api/plans/${id}`, { method: "DELETE" })
        : fetchJson(`/api/plans/${id}`, {
            method: "PATCH",
            body: JSON.stringify({ status: action === "activate" ? "active" : "archived" }),
          }),
    onSuccess: () => invalidatePlanning(queryClient),
  });
}

// Rebuilds one week of a plan, from templates or with the AI coach.
export function useRebuildWeek(planId: number, weekStart: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (mode: "template" | "ai") =>
      fetchJson(`/api/plans/${planId}/generate`, {
        method: "POST",
        body: JSON.stringify({ mode, weeks: [weekStart] }),
      }),
    onSuccess: () => invalidatePlanning(queryClient),
  });
}

// Resumes, fills from templates or cancels a plan's generation; `pending` are the weeks still unwritten.
export function useGenerationAction(planId: number, pending: string[]) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (action: "resume" | "template" | "cancel") =>
      action === "cancel"
        ? fetchJson(`/api/plans/${planId}/generate/cancel`, { method: "POST" })
        : fetchJson(`/api/plans/${planId}/generate`, {
            method: "POST",
            body: JSON.stringify(action === "resume" ? { mode: "ai" } : { mode: "template", weeks: pending }),
          }),
    onSuccess: () => invalidatePlanning(queryClient),
  });
}

// The skeleton a build would produce, without saving anything.
export function usePreviewPlan() {
  return useMutation({
    mutationFn: (payload: unknown) =>
      fetchJson<{ skeleton: PlanSkeleton }>("/api/plans/preview", { method: "POST", body: JSON.stringify(payload) }),
  });
}

export function useBuildPlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ payload, mode, activate }: { payload: unknown; mode: "template" | "ai"; activate: boolean }) =>
      fetchJson<Plan & { warning?: string }>("/api/plans/build", {
        method: "POST",
        body: JSON.stringify({ ...(payload as object), mode, activate }),
      }),
    onSuccess: () => invalidatePlanning(queryClient),
  });
}

// Turns a plan into a season around the given races.
export function useSaveSeason(planId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (goalIds: number[]) =>
      fetchJson(`/api/plans/${planId}/season`, { method: "POST", body: JSON.stringify({ goalIds }) }),
    onSuccess: () => invalidatePlanning(queryClient),
  });
}

export function useStartReview(planId: number, weekStart: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => fetchJson(`/api/plans/${planId}/review`, { method: "POST", body: JSON.stringify({ weekStart }) }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: planKeys.review(planId, weekStart) });
      void queryClient.invalidateQueries({ queryKey: aiKeys.all });
    },
  });
}
