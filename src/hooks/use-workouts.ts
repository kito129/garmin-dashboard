import { keepPreviousData, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { invalidatePlanning } from "@/hooks/use-plans";
import { fetchJson } from "@/lib/api";
import type { z } from "zod";
import type { WorkoutPatch, WorkoutPreview, workoutInput } from "@/lib/contract/plans";
import type { WorkoutSpec } from "@/lib/training/workout";

export const workoutKeys = { preview: ["workout-preview"] as const };

// The steps and text the server would save for this spec in this plan. A POST, but read-only and
// repeatable, so it is a query; the old text stays on screen while an edit is being previewed.
export const workoutPreviewQuery = (spec: WorkoutSpec | null, planId: number) =>
  queryOptions({
    queryKey: [...workoutKeys.preview, spec, planId] as const,
    queryFn: () =>
      fetchJson<WorkoutPreview>("/api/workouts/preview", { method: "POST", body: JSON.stringify({ spec, planId }) }),
    enabled: spec !== null,
    placeholderData: keepPreviousData,
    // A 4xx hides the preview at once, and a preview is not worth retrying. Always rebuilt on open, so a
    // VDOT, plan or goal change shows in the zones.
    retry: false,
    staleTime: 0,
  });

// Adds a workout to a plan, or edits `workoutId`. Steps are rebuilt on the server from the spec.
export function useSaveWorkout(planId: number, workoutId: number | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: z.input<typeof workoutInput> | WorkoutPatch) =>
      fetchJson(workoutId !== undefined ? `/api/workouts/${workoutId}` : `/api/plans/${planId}/workouts`, {
        method: workoutId !== undefined ? "PATCH" : "POST",
        body: JSON.stringify({ ...body, steps: null }),
      }),
    onSuccess: () => invalidatePlanning(queryClient),
  });
}

function usePatchWorkout<V>(workoutId: number | undefined, toBody: (vars: V) => object) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: V) =>
      fetchJson(`/api/workouts/${workoutId!}`, { method: "PATCH", body: JSON.stringify(toBody(vars)) }),
    onSuccess: () => invalidatePlanning(queryClient),
  });
}

export function useSetWorkoutStatus(workoutId: number | undefined) {
  return usePatchWorkout(workoutId, (status: "planned" | "skipped") => ({ status }));
}

// The activity stops counting for this workout.
export function useUnlinkActivity(workoutId: number | undefined) {
  return usePatchWorkout(workoutId, (activityId: number) => ({ excludeActivityId: activityId }));
}

export function useDeleteWorkout(workoutId: number | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => fetchJson(`/api/workouts/${workoutId!}`, { method: "DELETE" }),
    onSuccess: () => invalidatePlanning(queryClient),
  });
}
