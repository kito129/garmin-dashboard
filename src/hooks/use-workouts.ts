import { useMutation, useQueryClient } from "@tanstack/react-query";
import { invalidatePlanning } from "@/hooks/use-plans";
import { fetchJson } from "@/lib/api";

// Adds a workout to a plan, or edits `workoutId`. Steps are rebuilt on the server from the spec.
export function useSaveWorkout(planId: number, workoutId: number | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: object) =>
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
