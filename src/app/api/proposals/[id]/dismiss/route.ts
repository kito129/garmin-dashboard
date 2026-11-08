import { notFound, requireId, route } from "@/app/api/_lib/http";
import { dismissProposal, getProposal } from "@/lib/queries/proposals";

export const POST = route(async (_request, ctx: RouteContext<"/api/proposals/[id]/dismiss">) => {
  const id = await requireId(ctx);
  const proposal = getProposal(id);
  if (!proposal) return notFound("Proposal");
  return dismissProposal(id)
    ? Response.json({ dismissed: id })
    : Response.json({ error: `This proposal was already ${proposal.status}` }, { status: 409 });
});
