import type { NextRequest } from "next/server";
import { badRequest, notFound } from "@/app/api/_lib/http";
import { validateMatch } from "@/lib/metrics/padel";
import { activityExists, deletePadel, MAX_NAME_LENGTH, savePadel } from "@/lib/queries/annotations";

const name = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, MAX_NAME_LENGTH) : null;

export async function PUT(request: NextRequest, ctx: RouteContext<"/api/activities/[id]/padel">) {
  const id = Number((await ctx.params).id);
  const activity = activityExists(id);
  if (!activity) return notFound("Activity");
  if (activity.sport !== "racket") return badRequest("Scores are only for racket sports");

  const body = await request.json().catch(() => null);
  if (!Array.isArray(body?.sets)) return badRequest("Send { sets: [{ us, them }] }");
  // Keep only the fields we know; superTiebreak is meaningful for the deciding set only.
  const sets = body.sets.map((s: Record<string, unknown>) => ({
    us: Number(s?.us),
    them: Number(s?.them),
    ...(s?.superTiebreak === true ? { superTiebreak: true } : {}),
  }));
  const result = validateMatch(sets);
  if (!result.ok) return Response.json({ error: "Invalid score", errors: result.errors }, { status: 400 });

  const match = { sets, partner: name(body.partner), opponents: name(body.opponents) };
  savePadel(id, match);
  return Response.json({ ...match, winner: result.winner });
}

export async function DELETE(_request: NextRequest, ctx: RouteContext<"/api/activities/[id]/padel">) {
  const id = Number((await ctx.params).id);
  if (!activityExists(id)) return notFound("Activity");
  deletePadel(id);
  return Response.json({ sets: null });
}
