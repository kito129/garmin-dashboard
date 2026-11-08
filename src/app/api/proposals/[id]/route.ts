import { HttpError, notFound, readBody, requireId, route } from "@/app/api/_lib/http";
import { proposalPatch } from "@/lib/contract/plans";
import { applyProposal, dismissProposal, getProposal, proposalView } from "@/lib/queries/proposals";

export const GET = route(async (_request, ctx: RouteContext<"/api/proposals/[id]">) => {
  const proposal = getProposal(await requireId(ctx));
  return proposal ? Response.json(proposalView(proposal)) : notFound("Proposal");
});

export const PATCH = route(async (request, ctx: RouteContext<"/api/proposals/[id]">) => {
  const id = await requireId(ctx);
  const proposal = getProposal(id);
  if (!proposal) return notFound("Proposal");
  const body = await readBody(request, proposalPatch);
  if ("response" in body) return body.response;
  const done = new HttpError(409, `This proposal was already ${proposal.status}`);
  if (body.data.status === "applied") {
    const result = applyProposal(id);
    if (!result) throw done;
    return Response.json(result);
  }
  if (!dismissProposal(id)) throw done;
  return Response.json({ dismissed: id });
});
