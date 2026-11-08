import { notFound, requireId, route } from "@/app/api/_lib/http";
import { getPlan } from "@/lib/queries/plans";
import { listProposals, proposalView } from "@/lib/queries/proposals";

// Changes the coach suggested for this plan that are waiting for a decision.
export const GET = route(async (_request, ctx: RouteContext<"/api/plans/[id]/proposals">) => {
  const id = await requireId(ctx);
  if (!getPlan(id)) return notFound("Plan");
  return Response.json(listProposals(id).map((p) => proposalView(p)));
});
