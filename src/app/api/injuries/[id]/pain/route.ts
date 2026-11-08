import type { NextRequest } from "next/server";
import { activityExists } from "@/lib/queries/annotations";
import { addPain, getInjury } from "@/lib/queries/injuries";
import { notFound, readBody, routeId } from "@/app/api/_lib/http";
import { painInput } from "@/lib/training/injury-schemas";

// Logs pain for an injury: during the activity and the morning after, 0-10.
export async function POST(request: NextRequest, ctx: RouteContext<"/api/injuries/[id]/pain">) {
  const id = await routeId(ctx);
  if (!getInjury(id)) return notFound("Injury");
  const body = await readBody(request, painInput);
  if ("response" in body) return body.response;
  if (body.data.activityId && !activityExists(body.data.activityId)) return notFound("Activity");
  return Response.json(addPain(id, body.data), { status: 201 });
}
