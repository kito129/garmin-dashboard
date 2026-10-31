import type { NextRequest } from "next/server";
import { z } from "zod";
import { notFound, readBody, routeId } from "@/lib/http";
import { applyProposal, dismissProposal, getProposal, proposalView } from "@/lib/queries/proposals";

const proposalAction = z.object({ action: z.enum(["apply", "dismiss"]) });

export async function GET(_request: NextRequest, ctx: RouteContext<"/api/proposals/[id]">) {
  const proposal = getProposal(await routeId(ctx));
  return proposal ? Response.json(proposalView(proposal)) : notFound("Proposal");
}

export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/proposals/[id]">) {
  const id = await routeId(ctx);
  const proposal = getProposal(id);
  if (!proposal) return notFound("Proposal");
  const body = await readBody(request, proposalAction);
  if ("response" in body) return body.response;
  if (body.data.action === "apply") {
    const result = applyProposal(id);
    return result
      ? Response.json(result)
      : Response.json({ error: `This proposal was already ${proposal.status}` }, { status: 409 });
  }
  return dismissProposal(id)
    ? Response.json({ dismissed: id })
    : Response.json({ error: `This proposal was already ${proposal.status}` }, { status: 409 });
}
