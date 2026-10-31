import type { NextRequest } from "next/server";
import { z } from "zod";
import { aiErrorResponse } from "@/lib/ai/errors";
import type { GenerationState } from "@/lib/ai/plan-generator";
import { startPlanGeneration } from "@/lib/ai/plan-generator";
import { busy, notFound, readBody, routeId } from "@/lib/http";
import { cancelAiJob } from "@/lib/jobs/ai-job";
import { fillPlanFromTemplate } from "@/lib/queries/plan-builder";
import { getPlan, updatePlan } from "@/lib/queries/plans";

const request = z.object({
  mode: z.enum(["template", "ai"]),
  weeks: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).max(60).optional(),
});

// Rebuilds weeks of a generated plan: from templates right away, or with the AI coach in the
// background (all weeks not written yet by default). Your own, edited and fixed workouts stay.
export async function POST(req: NextRequest, ctx: RouteContext<"/api/plans/[id]/generate">) {
  const id = await routeId(ctx);
  const plan = getPlan(id);
  if (!plan) return notFound("Plan");
  if (!plan.skeleton) return Response.json({ error: "This plan was written by hand and has no skeleton to generate from" }, { status: 409 });
  const body = await readBody(req, request);
  if ("response" in body) return body.response;
  if (body.data.mode === "template") return Response.json(fillPlanFromTemplate(id, undefined, body.data.weeks));
  try {
    const started = await startPlanGeneration(id, body.data.weeks);
    if (!started.started) return busy(started.current?.label);
    return Response.json({ started: true }, { status: 202 });
  } catch (e) {
    return aiErrorResponse(e);
  }
}

// Stops an AI generation. The weeks already written stay; the rest can be resumed later.
export async function DELETE(_request: NextRequest, ctx: RouteContext<"/api/plans/[id]/generate">) {
  const id = await routeId(ctx);
  const plan = getPlan(id);
  if (!plan) return notFound("Plan");
  const stopped = cancelAiJob(`plan:${id}`);
  // A job that died with its process still says "running": mark it so the page offers Resume.
  const generation = plan.generation as GenerationState | null;
  if (!stopped && generation?.status === "running") updatePlan(id, { generation: { ...generation, status: "cancelled", finishedAt: Date.now() } });
  return Response.json({ stopped });
}
