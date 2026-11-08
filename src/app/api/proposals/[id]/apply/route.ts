import { notFound, requireId, route } from "@/app/api/_lib/http";
import { applyProposal, getProposal } from "@/lib/queries/proposals";

export const POST = route(async (_request, ctx: RouteContext<"/api/proposals/[id]/apply">) => {
  const id = await requireId(ctx);
  const proposal = getProposal(id);
  if (!proposal) return notFound("Proposal");
  const result = applyProposal(id);
  return result
    ? Response.json(result)
    : Response.json({ error: `This proposal was already ${proposal.status}` }, { status: 409 });
});
