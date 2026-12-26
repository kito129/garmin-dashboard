import {
  queryOptions,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import type { z } from "zod";
import { aiKeys } from "@/hooks/use-ai";
import { fetchJson } from "@/lib/api";
import { todayLocal } from "@/lib/dates";
import type { ReviewState } from "@/lib/contract/ai";
import type { buildInput, buildRequest } from "@/lib/contract/build";
import type { PlanProgress } from "@/lib/contract/analysis";
import type { Plan, PlanInputs, planCreate } from "@/lib/contract/plans";
import type { PlanningOverview, PlanProjection, PlanWeek } from "@/lib/contract/plans";
import type { PlanSkeleton } from "@/lib/training/skeleton";
import type { PlanSummary } from "@/lib/training/plan-summary";

export const planKeys = {
  all: ["planning"] as const,
  week: ["plan-week"] as const,
  projection: ["plan-projection"] as const,
  summary: ["plan-summary"] as const,
  progress: ["plan-progress"] as const,
  review: (planId: number, weekStart: string) => ["plan-review", planId, weekStart] as const,
  suggest: ["plan-suggest"] as const,
};
export const GOAL_COMPARISON_KEY = ["goal-comparison"];
export const INJURIES_KEY = ["injuries"];

// Plans, the active one and goals; polled while the AI coach is writing a plan.
export const planningQuery = () =>
  queryOptions({
    queryKey: planKeys.all,
    queryFn: () => fetchJson<PlanningOverview>("/api/plans"),
    refetchInterval: (query) => (query.state.data?.plans.some((p) => p.generating) ? 4_000 : false),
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

// Several weeks at once, one request each, so the month and 4-week views share the Week view's cache.
export function usePlanWeeks(planId: number, weekStarts: string[]) {
  return useQueries({ queries: weekStarts.map((w) => planWeekQuery(planId, w)) });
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

// The key numbers before the plan against its latest 4 weeks. "Today" is in the key so it refetches when the
// day changes.
export const planProgressQuery = (planId: number, excludeShort: boolean) => {
  const today = todayLocal();
  return queryOptions({
    queryKey: [...planKeys.progress, planId, today, excludeShort],
    queryFn: () => fetchJson<PlanProgress>(`/api/plans/${planId}/progress?today=${today}&excludeShort=${excludeShort}`),
  });
};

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

export function invalidatePlanning(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: planKeys.all });
  void queryClient.invalidateQueries({ queryKey: planKeys.week });
  void queryClient.invalidateQueries({ queryKey: planKeys.projection });
  void queryClient.invalidateQueries({ queryKey: planKeys.summary });
  void queryClient.invalidateQueries({ queryKey: planKeys.progress });
  void queryClient.invalidateQueries({ queryKey: GOAL_COMPARISON_KEY });
  void queryClient.invalidateQueries({ queryKey: INJURIES_KEY });
}

// After any change to plans, goals or workouts.
export function useRefreshPlanning() {
  const queryClient = useQueryClient();
  return () => invalidatePlanning(queryClient);
}

// An empty plan; workouts are added day by day.
export function useCreatePlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (plan: z.input<typeof planCreate>) =>
      fetchJson<Plan>("/api/plans", { method: "POST", body: JSON.stringify(plan) }),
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
    mutationFn: (payload: z.input<typeof buildInput>) =>
      fetchJson<{ skeleton: PlanSkeleton }>("/api/plans/preview", { method: "POST", body: JSON.stringify(payload) }),
  });
}

export function useBuildPlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: z.input<typeof buildRequest>) =>
      fetchJson<Plan & { warning?: string }>("/api/plans/build", { method: "POST", body: JSON.stringify(body) }),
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
