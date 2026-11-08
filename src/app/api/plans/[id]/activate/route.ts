import { notFound, requireId, route } from "@/app/api/_lib/http";
import { activatePlan } from "@/lib/queries/plans";

// Makes this the active plan; the one active before is archived.
export const POST = route(async (_request, ctx: RouteContext<"/api/plans/[id]/activate">) => {
  const plan = activatePlan(await requireId(ctx));
  return plan ? Response.json(plan) : notFound("Plan");
});
