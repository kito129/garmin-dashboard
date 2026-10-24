import { suggestInputs } from "@/lib/queries/plan-builder";

// Starting answers for the plan builder, read from the last eight weeks.
export async function GET() {
  return Response.json(suggestInputs());
}
