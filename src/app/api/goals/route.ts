import { readBody, route } from "@/app/api/_lib/http";
import { createGoal, listGoals } from "@/lib/queries/plans";
import { goalInput } from "@/lib/training/plan-schemas";

export const GET = route(async () => Response.json(listGoals()));

export const POST = route(async (request) => {
  const body = await readBody(request, goalInput);
  if ("response" in body) return body.response;
  return Response.json(createGoal(body.data), { status: 201 });
});
