import type { NextRequest } from "next/server";
import type { GenerationState } from "@/lib/ai/plan-generator";
import { idParam, notFound } from "@/lib/http";
import { cancelAiJob } from "@/lib/jobs/ai-job";
import { getPlan, updatePlan } from "@/lib/queries/plans";

// Stops an AI generation. The weeks already written stay; the rest can be resumed later.
export async function POST(_request: NextRequest, ctx: RouteContext<"/api/plans/[id]/generate/cancel">) {
  const id = idParam((await ctx.params).id) ?? 0;
  const plan = getPlan(id);
  if (!plan) return notFound("Plan");
  const stopped = cancelAiJob(`plan:${id}`);
  // A job that died with its process still says "running": mark it so the page offers Resume.
  const generation = plan.generation as GenerationState | null;
  if (!stopped && generation?.status === "running") updatePlan(id, { generation: { ...generation, status: "cancelled", finishedAt: Date.now() } });
  return Response.json({ stopped });
}
