import { currentFitness } from "@/lib/queries/fitness";

export async function GET() {
  return Response.json(currentFitness());
}
