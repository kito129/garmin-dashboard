import type { NextRequest } from "next/server";
import { notFound, routeId } from "@/app/api/_lib/http";
import { dismissProposal, getProposal } from "@/lib/queries/proposals";

export async function POST(_request: NextRequest, ctx: RouteContext<"/api/proposals/[id]/dismiss">) {
  const id = await routeId(ctx);
  const proposal = getProposal(id);
  if (!proposal) return notFound("Proposal");
  return dismissProposal(id)
    ? Response.json({ dismissed: id })
    : Response.json({ error: `This proposal was already ${proposal.status}` }, { status: 409 });
}
