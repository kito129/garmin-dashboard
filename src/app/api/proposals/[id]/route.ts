import { notFound, requireId, route } from "@/app/api/_lib/http";
import { getProposal, proposalView } from "@/lib/queries/proposals";

export const GET = route(async (_request, ctx: RouteContext<"/api/proposals/[id]">) => {
  const proposal = getProposal(await requireId(ctx));
  return proposal ? Response.json(proposalView(proposal)) : notFound("Proposal");
});
