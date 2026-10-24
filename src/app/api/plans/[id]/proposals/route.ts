import type { NextRequest } from "next/server";
import { idParam, notFound } from "@/lib/http";
import { getPlan } from "@/lib/queries/plans";
import { listProposals, proposalView } from "@/lib/queries/proposals";

// Changes the coach suggested for this plan that are waiting for a decision.
export async function GET(_request: NextRequest, ctx: RouteContext<"/api/plans/[id]/proposals">) {
  const id = idParam((await ctx.params).id) ?? 0;
  if (!getPlan(id)) return notFound("Plan");
  return Response.json(listProposals(id).map((p) => proposalView(p)));
}
