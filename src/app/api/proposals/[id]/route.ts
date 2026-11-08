import type { NextRequest } from "next/server";
import { notFound, routeId } from "@/app/api/_lib/http";
import { getProposal, proposalView } from "@/lib/queries/proposals";

export async function GET(_request: NextRequest, ctx: RouteContext<"/api/proposals/[id]">) {
  const proposal = getProposal(await routeId(ctx));
  return proposal ? Response.json(proposalView(proposal)) : notFound("Proposal");
}
