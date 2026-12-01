import { route } from "@/app/api/_lib/http";
import { listActivities } from "@/lib/queries/activities";

export const GET = route(async () => Response.json(listActivities()));
