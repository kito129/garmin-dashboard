import { listActivities } from "@/lib/queries/activities";

export async function GET() {
  return Response.json(listActivities());
}
