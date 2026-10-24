import type { NextRequest } from "next/server";
import { idParam, notFound } from "@/lib/http";
import { activatePlan } from "@/lib/queries/plans";

// Makes this the active plan; the one active before is archived.
export async function POST(_request: NextRequest, ctx: RouteContext<"/api/plans/[id]/activate">) {
  const plan = activatePlan(idParam((await ctx.params).id) ?? 0);
  return plan ? Response.json(plan) : notFound("Plan");
}
