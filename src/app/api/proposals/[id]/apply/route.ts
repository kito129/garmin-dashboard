import type { NextRequest } from "next/server";
import { idParam, notFound } from "@/lib/http";
import { applyProposal, getProposal } from "@/lib/queries/proposals";

export async function POST(_request: NextRequest, ctx: RouteContext<"/api/proposals/[id]/apply">) {
  const id = idParam((await ctx.params).id) ?? 0;
  const proposal = getProposal(id);
  if (!proposal) return notFound("Proposal");
  const result = applyProposal(id);
  return result ? Response.json(result) : Response.json({ error: `This proposal was already ${proposal.status}` }, { status: 409 });
}
