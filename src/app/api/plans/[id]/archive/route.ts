import type { NextRequest } from "next/server";
import { idParam, notFound } from "@/lib/http";
import { archivePlan } from "@/lib/queries/plans";

export async function POST(_request: NextRequest, ctx: RouteContext<"/api/plans/[id]/archive">) {
  const plan = archivePlan(idParam((await ctx.params).id) ?? 0);
  return plan ? Response.json(plan) : notFound("Plan");
}
