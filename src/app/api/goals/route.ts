import { readBody } from "@/app/api/_lib/http";
import { createGoal, listGoals } from "@/lib/queries/plans";
import { goalInput } from "@/lib/training/plan-schemas";

export async function GET() {
  return Response.json(listGoals());
}

export async function POST(request: Request) {
  const body = await readBody(request, goalInput);
  if ("response" in body) return body.response;
  return Response.json(createGoal(body.data), { status: 201 });
}
