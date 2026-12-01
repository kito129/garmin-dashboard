import { notFound, readBody, route } from "@/app/api/_lib/http";
import { workoutPreviewBody, type WorkoutPreview } from "@/lib/contract/plans";
import { resolveWorkout } from "@/lib/queries/planning";
import { getPlan } from "@/lib/queries/plans";
import { describeSteps } from "@/lib/training/workout";

// What a workout spec would be saved as, without saving anything.
export const POST = route(async (request) => {
  const body = await readBody(request, workoutPreviewBody);
  if ("response" in body) return body.response;
  const { spec, planId } = body.data;
  const plan = planId ? getPlan(planId) : null;
  if (planId && !plan) return notFound("Plan");
  const resolved = resolveWorkout({ spec }, plan);
  // The fallbacks only satisfy the types: resolveWorkout always fills both for a spec.
  const steps = resolved.steps ?? [];
  const durationS = resolved.durationS ?? spec.min * 60;
  return Response.json({ steps, durationS, text: describeSteps(steps) } satisfies WorkoutPreview);
});
