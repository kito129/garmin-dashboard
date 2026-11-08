import type { NextRequest } from "next/server";
import { notFound, routeId } from "@/app/api/_lib/http";
import { activatePlan } from "@/lib/queries/plans";

// Makes this the active plan; the one active before is archived.
export async function POST(_request: NextRequest, ctx: RouteContext<"/api/plans/[id]/activate">) {
  const plan = activatePlan(await routeId(ctx));
  return plan ? Response.json(plan) : notFound("Plan");
}
