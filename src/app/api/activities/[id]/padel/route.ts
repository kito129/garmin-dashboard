import { z } from "zod";
import { badRequest, notFound, readBody, requireId, route } from "@/app/api/_lib/http";
import { validateMatch } from "@/lib/metrics/padel";
import { activityExists, deletePadel, MAX_NAME_LENGTH, savePadel } from "@/lib/queries/annotations";

const name = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, MAX_NAME_LENGTH) : null;

const matchBody = z.object({
  sets: z.array(z.object({ us: z.coerce.number(), them: z.coerce.number(), superTiebreak: z.boolean().optional() })),
  partner: z.unknown().optional(),
  opponents: z.unknown().optional(),
});

export const PUT = route(async (request, ctx: RouteContext<"/api/activities/[id]/padel">) => {
  const id = await requireId(ctx);
  const activity = activityExists(id);
  if (!activity) return notFound("Activity");
  if (activity.sport !== "racket") return badRequest("Scores are only for racket sports");

  const body = await readBody(request, matchBody);
  if ("response" in body) return body.response;
  // Keep only the fields we know; superTiebreak is meaningful for the deciding set only.
  const sets = body.data.sets.map((s) => ({
    us: s.us,
    them: s.them,
    ...(s.superTiebreak === true ? { superTiebreak: true } : {}),
  }));
  const result = validateMatch(sets);
  if (!result.ok) return Response.json({ error: "Invalid score", errors: result.errors }, { status: 400 });

  const match = { sets, partner: name(body.data.partner), opponents: name(body.data.opponents) };
  savePadel(id, match);
  return Response.json({ ...match, winner: result.winner });
});

export const DELETE = route(async (_request, ctx: RouteContext<"/api/activities/[id]/padel">) => {
  const id = await requireId(ctx);
  if (!activityExists(id)) return notFound("Activity");
  deletePadel(id);
  return Response.json({ sets: null });
});
