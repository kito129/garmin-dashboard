import { notFound, requireId, route } from "@/app/api/_lib/http";
import { archivePlan } from "@/lib/queries/plans";

export const POST = route(async (_request, ctx: RouteContext<"/api/plans/[id]/archive">) => {
  const plan = archivePlan(await requireId(ctx));
  return plan ? Response.json(plan) : notFound("Plan");
});
