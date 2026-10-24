import type { NextRequest } from "next/server";
import { idParam, notFound } from "@/lib/http";
import { getProposal, proposalView } from "@/lib/queries/proposals";

export async function GET(_request: NextRequest, ctx: RouteContext<"/api/proposals/[id]">) {
  const proposal = getProposal(idParam((await ctx.params).id) ?? 0);
  return proposal ? Response.json(proposalView(proposal)) : notFound("Proposal");
}
