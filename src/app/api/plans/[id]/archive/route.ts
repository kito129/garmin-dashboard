import type { NextRequest } from "next/server";
import { notFound, routeId } from "@/lib/http";
import { archivePlan } from "@/lib/queries/plans";

export async function POST(_request: NextRequest, ctx: RouteContext<"/api/plans/[id]/archive">) {
  const plan = archivePlan(await routeId(ctx));
  return plan ? Response.json(plan) : notFound("Plan");
}
